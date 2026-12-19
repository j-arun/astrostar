import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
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
  X,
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
  GeneralQuestionSlotId,
  GeneralQuestionSystemId,
  resolveGeneralQuestionSlot,
  runGeneralQuestionStage1,
  runStage2ValidateWindow,
  SavedGeneralQuestionItem,
  Stage1BlueprintWindow
} from '../services/generalQuestionMeshService';
import { downloadGeneralQuestionPdf } from '../services/assetAndGeneralPdfExport';
import { renderEditorialMarkdown } from './ChartLifeHistorySection';

interface GeneralQuestionPageProps {
  personId: string;
  profile: Partial<PersonMaster> & { person_id: string; person_name?: string };
  symbolicLabel?: string;
  placements: NatalPlacement[];
  enrichment?: NatalV1EnrichmentInput;
  questions: SavedGeneralQuestionItem[];
  isLoadingQuestions?: boolean;
  defaultProvider?: GeneralQuestionProviderId;
  onSaveQuestion: (item: SavedGeneralQuestionItem) => Promise<void> | void;
  onDeleteQuestion: (questionId: string) => Promise<void> | void;
  onDeleteAllQuestions?: () => Promise<void> | void;
}

const STARTER_QUESTIONS = [
  'Do I have the capability of buying a house?',
  'Do I have a strong chance of foreign settlement?',
  'When and how can marriage materialize?',
  'Is a major career transition or business launch supported?'
];

function summarizeQuestionMeta(item: SavedGeneralQuestionItem): string {
  const readySlots = (Object.entries(item.slots) as Array<[GeneralQuestionSlotId, any]>).filter(
    ([, data]) => data?.success
  );
  const parts: string[] = [];
  const hasParashara = readySlots.some(([k]) => k.startsWith('parashara_'));
  const hasKp = readySlots.some(([k]) => k.startsWith('kp_'));
  if (hasParashara) parts.push('Parashara');
  if (hasKp) parts.push('KP');
  const validatedCount = readySlots.reduce(
    (sum, [, data]) => sum + Object.keys(data?.validationsByWindowId || {}).length,
    0
  );
  const totalWindows = readySlots.reduce(
    (max, [, data]) => Math.max(max, Array.isArray(data?.parsedWindows) ? data.parsedWindows.length : 0),
    0
  );
  if (totalWindows > 0) {
    parts.push(`${validatedCount} validated`);
  }
  if (parts.length === 0) return 'Draft';
  return parts.join(' · ');
}

function formatShortDate(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export const GeneralQuestionPage: React.FC<GeneralQuestionPageProps> = ({
  personId,
  profile,
  symbolicLabel,
  placements,
  enrichment,
  questions,
  isLoadingQuestions = false,
  defaultProvider = 'gemini_pro',
  onSaveQuestion,
  onDeleteQuestion,
  onDeleteAllQuestions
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
  const [confirmDeleteQuestionId, setConfirmDeleteQuestionId] = useState<string | null>(null);
  const [confirmDeleteAll, setConfirmDeleteAll] = useState<boolean>(false);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);

  const abortRef = useRef<AbortController | null>(null);
  const cancelAllRef = useRef<boolean>(false);
  const auditPanelRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);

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
    setExpandedValidationId(null);
  }, [questions, activeQuestionId]);

  const activeQuestionItem = useMemo(
    () => questions.find(q => q.id === activeQuestionId) || null,
    [questions, activeQuestionId]
  );

  const effectiveQuestionText = activeQuestionItem ? activeQuestionItem.question : newQuestionDraft.trim();
  const activeSlotId = resolveGeneralQuestionSlot(activeSystem, selectedProvider);
  const activeSlotData = activeQuestionItem?.slots[activeSlotId];

  const expandedWindow = useMemo(
    () => activeSlotData?.parsedWindows?.find(w => w.id === expandedValidationId) || null,
    [activeSlotData, expandedValidationId]
  );
  const expandedValidation = expandedWindow
    ? activeSlotData?.validationsByWindowId?.[expandedWindow.id] || null
    : null;

  const isGeminiReady = Boolean(activeQuestionItem?.slots[resolveGeneralQuestionSlot(activeSystem, 'gemini_pro')]?.success);
  const isFableReady = Boolean(activeQuestionItem?.slots[resolveGeneralQuestionSlot(activeSystem, 'claude_fable')]?.success);
  const isBusy = runningStage1Slot !== null || validatingWindowId !== null;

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

  const handleStartNewQuestion = () => {
    setActiveQuestionId(null);
    setExpandedValidationId(null);
    setValidationError(null);
    setConfirmDeleteQuestionId(null);
    setTimeout(() => composerRef.current?.focus(), 40);
  };

  const handleDeleteQuestion = async (questionId: string) => {
    if (isDeleting) return;
    setIsDeleting(true);
    try {
      cancelAllRef.current = true;
      abortRef.current?.abort();
      await onDeleteQuestion(questionId);
      setConfirmDeleteQuestionId(null);
      setExpandedValidationId(null);
      setValidationError(null);
      if (activeQuestionId === questionId) {
        setNewQuestionDraft('');
      }
    } finally {
      setIsDeleting(false);
    }
  };

  const handleDeleteAllQuestions = async () => {
    if (isDeleting) return;
    setIsDeleting(true);
    try {
      cancelAllRef.current = true;
      abortRef.current?.abort();
      if (onDeleteAllQuestions) {
        await onDeleteAllQuestions();
      } else {
        for (const q of questions) {
          await onDeleteQuestion(q.id);
        }
      }
      setConfirmDeleteAll(false);
      setConfirmDeleteQuestionId(null);
      setExpandedValidationId(null);
      setValidationError(null);
      setActiveQuestionId(null);
      setNewQuestionDraft('');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleRunStage1 = async (providerId: GeneralQuestionProviderId) => {
    const qText = (activeQuestionItem ? activeQuestionItem.question : newQuestionDraft).trim();
    if (!qText || isBusy || isLoadingQuestions) return;

    const slotId = resolveGeneralQuestionSlot(activeSystem, providerId);
    setSelectedProvider(providerId);
    setRunningStage1Slot(slotId);
    setValidationError(null);
    setExpandedValidationId(null);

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

  const openAuditPanel = (winId: string) => {
    setExpandedValidationId(winId);
    setTimeout(() => {
      auditPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);
  };

  const handleValidateSingleWindow = async (win: Stage1BlueprintWindow) => {
    if (!activeQuestionItem || !activeSlotData?.success || isBusy) return;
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
      openAuditPanel(win.id);
    } finally {
      abortRef.current = null;
      setValidatingWindowId(null);
    }
  };

  const handleValidateAllSequentially = async () => {
    if (!activeQuestionItem || !activeSlotData?.success || isBusy) return;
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

  const profileDescriptor = symbolicLabel ? `${personId} · ${symbolicLabel}` : personId;

  const validatedCountOnActive = activeSlotData?.parsedWindows?.filter(
    w => Boolean(activeSlotData.validationsByWindowId?.[w.id])
  ).length || 0;

  return (
    <div className="w-full max-w-[1440px] mx-auto space-y-6 pb-12">
      {/* Page Masthead — clean editorial hierarchy */}
      <header className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-slate-300/60 dark:border-white/10">
        <div className="space-y-1.5 min-w-0">
          <div className="text-xs font-medium text-sky-700 dark:text-sky-300 tracking-wide">
            {profileDescriptor}
            <span className="mx-2 text-slate-400 dark:text-slate-500" aria-hidden="true">·</span>
            <span>Blind Blueprint & Real-Sky Validation</span>
          </div>
          <h2 className="font-serif text-3xl sm:text-[2.15rem] font-semibold tracking-tight text-slate-900 dark:text-white leading-tight [text-wrap:balance]">
            General Question
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300 max-w-2xl leading-relaxed">
            Ask privately with zero transits sent first to generate a pure natal blueprint, then audit each Dasha-Bhukti window one by one against the live sky.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {activeQuestionItem && (
            <button
              type="button"
              onClick={handleStartNewQuestion}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold transition cursor-pointer whitespace-nowrap shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>New Question</span>
            </button>
          )}
        </div>
      </header>

      {/* Spacious Two-Column Research Desk */}
      <div className="grid grid-cols-1 xl:grid-cols-[296px_minmax(0,1fr)] gap-6 items-start">
        {/* Left Rail: Confidential Question Vault */}
        <aside className="rounded-2xl border border-slate-300/70 dark:border-white/12 bg-white/75 dark:bg-slate-900/55 backdrop-blur-xl flex flex-col overflow-hidden xl:sticky xl:top-[73px]">
          <div className="px-4 py-3.5 border-b border-slate-200/80 dark:border-white/10 flex items-center justify-between gap-2">
            <div className="flex items-baseline gap-2 min-w-0">
              <h3 className="text-xs font-bold text-slate-900 dark:text-white whitespace-nowrap">
                Saved Questions
              </h3>
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                {questions.length}
              </span>
            </div>
            <button
              type="button"
              onClick={handleStartNewQuestion}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-sky-700 dark:text-sky-300 hover:bg-sky-500/10 transition cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New</span>
            </button>
          </div>

          <div className="max-h-[320px] xl:max-h-[calc(100vh-280px)] overflow-y-auto divide-y divide-slate-200/60 dark:divide-white/8">
            {isLoadingQuestions ? (
              <div className="px-4 py-8 flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Loading saved questions...</span>
              </div>
            ) : questions.length === 0 ? (
              <div className="px-4 py-8 text-center space-y-1.5">
                <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  No saved questions yet
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  Type a question on the right to create your first blind blueprint.
                </p>
              </div>
            ) : (
              questions.map(q => {
                const isSelected = q.id === activeQuestionId;
                const isConfirming = confirmDeleteQuestionId === q.id;
                return (
                  <div
                    key={q.id}
                    className={`group px-4 py-3 transition-colors ${
                      isSelected
                        ? 'bg-sky-500/12 dark:bg-sky-400/12'
                        : 'hover:bg-slate-100/70 dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveQuestionId(q.id);
                          setExpandedValidationId(null);
                          setValidationError(null);
                          setConfirmDeleteQuestionId(null);
                        }}
                        className="flex-1 min-w-0 text-left cursor-pointer space-y-1"
                      >
                        <p
                          className={`text-xs leading-snug line-clamp-2 ${
                            isSelected
                              ? 'font-semibold text-slate-950 dark:text-white'
                              : 'font-medium text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          {q.question}
                        </p>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
                          {summarizeQuestionMeta(q)}
                        </div>
                      </button>

                      {isConfirming ? (
                        <div className="flex items-center gap-1 shrink-0 pt-0.5">
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => handleDeleteQuestion(q.id)}
                            className="px-2 py-1 rounded-md bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-semibold cursor-pointer disabled:opacity-50"
                          >
                            Yes
                          </button>
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => setConfirmDeleteQuestionId(null)}
                            className="px-1.5 py-1 rounded-md text-[10px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/10 cursor-pointer"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => setConfirmDeleteQuestionId(q.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 opacity-70 group-hover:opacity-100 transition cursor-pointer shrink-0 disabled:opacity-40"
                          title="Delete this question permanently"
                          aria-label="Delete saved question"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="px-4 py-3 border-t border-slate-200/80 dark:border-white/10 bg-slate-50/60 dark:bg-white/[0.02] space-y-2.5">
            {questions.length > 0 && (
              confirmDeleteAll ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isDeleting}
                    onClick={handleDeleteAllQuestions}
                    className="flex-1 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    {isDeleting ? 'Deleting...' : `Delete All (${questions.length})`}
                  </button>
                  <button
                    type="button"
                    disabled={isDeleting}
                    onClick={() => setConfirmDeleteAll(false)}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/15 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-white/10 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteAll(true)}
                  className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-500/30 bg-rose-500/8 hover:bg-rose-500/15 text-rose-700 dark:text-rose-300 text-xs font-semibold transition cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete All Questions</span>
                </button>
              )
            )}
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              Deleting removes the saved file from disk and clears browser cache completely.
            </p>
          </div>
        </aside>

        {/* Right Stage: Dedicated Spacious Workspace */}
        <section className="rounded-2xl border border-slate-300/70 dark:border-white/12 bg-white/80 dark:bg-slate-900/55 backdrop-blur-xl overflow-hidden min-w-0">
          {/* Unified 4-Option Controls Toolbar */}
          <div className="px-5 sm:px-7 py-4 border-b border-slate-200/80 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              {/* System Segmented Toggle (2 systems) */}
              <div className="p-1 rounded-xl bg-slate-200/75 dark:bg-slate-950/60 flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setActiveSystem('parashara_jaimini');
                    setExpandedValidationId(null);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
                    activeSystem === 'parashara_jaimini'
                      ? 'bg-white dark:bg-amber-500/25 text-slate-950 dark:text-amber-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  Parashara / Jaimini
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveSystem('kp_system');
                    setExpandedValidationId(null);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
                    activeSystem === 'kp_system'
                      ? 'bg-sky-600 text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  KP System
                </button>
              </div>

              {/* Gemini & Fable Slots (completes the 4 options) */}
              {isGeminiReady ? (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedProvider('gemini_pro');
                    setExpandedValidationId(null);
                  }}
                  className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 transition ${
                    selectedProvider === 'gemini_pro'
                      ? 'bg-amber-600 text-white shadow-sm'
                      : 'border border-slate-300/80 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10'
                  }`}
                >
                  <span>Gemini Blueprint</span>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isBusy || !effectiveQuestionText}
                  onClick={() => handleRunStage1('gemini_pro')}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-xs font-semibold text-slate-950 flex items-center gap-1.5 cursor-pointer disabled:opacity-45 whitespace-nowrap shrink-0 transition shadow-sm"
                >
                  {runningStage1Slot === resolveGeneralQuestionSlot(activeSystem, 'gemini_pro') ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>Gemini Stage 1</span>
                </button>
              )}

              {isFableReady ? (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedProvider('claude_fable');
                    setExpandedValidationId(null);
                  }}
                  className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 transition ${
                    selectedProvider === 'claude_fable'
                      ? 'bg-purple-600 text-white shadow-sm'
                      : 'border border-slate-300/80 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10'
                  }`}
                >
                  <span>Fable Blueprint</span>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isBusy || !effectiveQuestionText}
                  onClick={() => handleRunStage1('claude_fable')}
                  className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-45 whitespace-nowrap shrink-0 transition shadow-sm"
                >
                  {runningStage1Slot === resolveGeneralQuestionSlot(activeSystem, 'claude_fable') ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Compass className="w-3.5 h-3.5" />
                  )}
                  <span>Fable Stage 1</span>
                </button>
              )}

              {isBusy && (
                <button
                  type="button"
                  onClick={handleCancelAny}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-700 dark:text-rose-200 border border-rose-500/35 text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  <span>Cancel</span>
                </button>
              )}
            </div>

            {/* Right Utility Controls */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={!effectiveQuestionText}
                onClick={() => copyText(stage1CopyText(), 'stage1')}
                className={`h-9 px-3 rounded-xl flex items-center gap-1.5 text-xs font-medium transition cursor-pointer disabled:opacity-40 whitespace-nowrap ${
                  copiedKey === 'stage1'
                    ? 'bg-emerald-500/15 border border-emerald-500/45 text-emerald-700 dark:text-emerald-300'
                    : 'border border-slate-300/80 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10'
                }`}
                title="Copy Stage 1 Blind Blueprint prompt (zero transits)"
              >
                {copiedKey === 'stage1' ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <>
                    <Eye className="w-3.5 h-3.5" />
                    <Copy className="w-3 h-3 opacity-75" />
                  </>
                )}
              </button>

              {activeQuestionItem && (
                <>
                  {confirmDeleteQuestionId === activeQuestionItem.id ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => handleDeleteQuestion(activeQuestionItem.id)}
                        className="h-9 px-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {isDeleting ? 'Deleting...' : 'Confirm Delete'}
                      </button>
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => setConfirmDeleteQuestionId(null)}
                        className="h-9 px-2.5 rounded-xl border border-slate-300/80 dark:border-white/15 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteQuestionId(activeQuestionItem.id)}
                      className="h-9 px-3 rounded-xl border border-rose-500/30 bg-rose-500/8 hover:bg-rose-500/18 text-rose-700 dark:text-rose-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
                      title="Permanently delete this confidential question and all its reports"
                      aria-label="Delete confidential question"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  )}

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
                    className="h-9 w-9 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 flex items-center justify-center cursor-pointer transition shadow-sm"
                    title="Download Stage 1 + Stage 2 Mesh Report PDF"
                    aria-label="Download General Question PDF"
                  >
                    <Download className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Spacious Workspace Content */}
          <div className="p-5 sm:p-8 space-y-8">
            {validationError && (
              <div className="px-4 py-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-800 dark:text-rose-200 text-sm flex items-center gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{validationError}</span>
              </div>
            )}

            {/* Question Composer OR Active Question Header */}
            {activeQuestionItem ? (
              <div className="pb-6 border-b border-slate-200/80 dark:border-white/10 space-y-2">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  <span className="font-semibold text-sky-700 dark:text-sky-300">Active Question</span>
                  <span aria-hidden="true">·</span>
                  <span>Zero transits sent in Stage 1</span>
                  {activeQuestionItem.createdAt && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>Saved {formatShortDate(activeQuestionItem.createdAt)}</span>
                    </>
                  )}
                  {activeSlotData?.success && activeSlotData.parsedWindows.length > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        {validatedCountOnActive} of {activeSlotData.parsedWindows.length} windows validated
                      </span>
                    </>
                  )}
                </div>
                <h3 className="font-serif text-2xl sm:text-[1.7rem] font-semibold text-slate-900 dark:text-white leading-snug max-w-4xl [text-wrap:balance]">
                  {activeQuestionItem.question}
                </h3>
              </div>
            ) : (
              <div className="py-4 sm:py-6 max-w-3xl space-y-6">
                <div className="space-y-2">
                  <h3 className="font-serif text-2xl sm:text-3xl font-semibold text-slate-900 dark:text-white [text-wrap:balance]">
                    What would you like to examine?
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    Choose Parashara / Jaimini or KP System above, then generate with Gemini or Fable. Your confidential question stays local to this workspace until you delete it.
                  </p>
                </div>

                <textarea
                  ref={composerRef}
                  rows={4}
                  value={newQuestionDraft}
                  onChange={e => setNewQuestionDraft(e.target.value)}
                  placeholder="Ask any general life question (for example: Do I have the capability of buying a house? What about foreign settlement, marriage, or career expansion?)"
                  className="w-full rounded-xl border border-slate-300 dark:border-white/20 bg-white/95 dark:bg-slate-950/60 px-4 py-3.5 text-sm sm:text-base text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500/60 resize-y leading-relaxed"
                />

                <div className="space-y-2.5">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Starting prompts
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {STARTER_QUESTIONS.map(sample => (
                      <button
                        key={sample}
                        type="button"
                        onClick={() => setNewQuestionDraft(sample)}
                        className="px-4 py-2.5 rounded-xl border border-slate-300/75 dark:border-white/12 bg-slate-50/60 dark:bg-white/[0.03] hover:bg-sky-50/80 dark:hover:bg-sky-500/10 hover:border-sky-400/50 text-left text-xs font-medium text-slate-700 dark:text-slate-200 transition cursor-pointer"
                      >
                        {sample}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Unboxed 2-Stage Workflow Overview */}
                <div className="pt-6 border-t border-slate-200/80 dark:border-white/10 grid grid-cols-1 sm:grid-cols-2 gap-6">
                  <div className="space-y-1.5">
                    <div className="text-xs font-bold text-slate-900 dark:text-white">
                      01. Pure Blind Blueprint
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      Zero live ephemeris data is sent. The model works strictly from natal promise, vargas, and dashas to rank up to 6 nearest high-probability windows with direct vs. retrograde and star-lord recipes.
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    <div className="text-xs font-bold text-slate-900 dark:text-white">
                      02. Single-Window Real-Sky Audit
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      Validate any single window—or run all sequentially one-by-one—against actual transits to see how the theoretical ceiling translates into reality-adjusted probability.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Loading State */}
            {runningStage1Slot === activeSlotId ? (
              <div className="py-20 flex flex-col items-center justify-center text-center space-y-3">
                <Loader2 className="w-8 h-8 text-sky-600 dark:text-sky-400 animate-spin" />
                <div className="font-serif text-lg font-semibold text-slate-900 dark:text-white">
                  Building Stage 1 Blind Blueprint
                </div>
                <p className="text-sm text-slate-600 dark:text-slate-300 max-w-lg leading-relaxed">
                  Evaluating pure natal promise, up to 6 nearest high-possibility Dasha-Bhukti windows, and Direct vs. Retrograde/Adisara transit recipes without peeking at the live sky.
                </p>
              </div>
            ) : activeSlotData?.success ? (
              <div className="space-y-10">
                {/* Stage 2 Candidate Windows Section */}
                {activeSlotData.parsedWindows.length > 0 && (
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-end justify-between gap-4">
                      <div className="space-y-1">
                        <h4 className="font-serif text-xl font-semibold text-slate-900 dark:text-white">
                          Stage 2 · Candidate Windows
                        </h4>
                        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                          Validate one focused window at a time for precision, or run all {activeSlotData.parsedWindows.length} sequentially (one call per window).
                        </p>
                      </div>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={handleValidateAllSequentially}
                        className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold flex items-center gap-2 cursor-pointer disabled:opacity-45 whitespace-nowrap transition shadow-sm"
                      >
                        {validatingAllProgress ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span className="tabular-nums">
                              Validating {validatingAllProgress.done} / {validatingAllProgress.total}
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

                    {/* Spacious Window Cards Grid */}
                    <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-4 items-stretch">
                      {activeSlotData.parsedWindows.map(win => {
                        const val = activeSlotData.validationsByWindowId?.[win.id];
                        const isRunningThis = validatingWindowId === win.id;
                        const isAuditOpen = expandedValidationId === win.id;
                        const realPct = val?.adjustedPct ?? null;
                        const alignmentTone =
                          realPct === null
                            ? ''
                            : realPct >= 70
                            ? 'text-emerald-700 dark:text-emerald-300'
                            : realPct >= 45
                            ? 'text-amber-700 dark:text-amber-300'
                            : 'text-rose-700 dark:text-rose-300';
                        const barColor =
                          realPct === null
                            ? 'bg-sky-500'
                            : realPct >= 70
                            ? 'bg-emerald-500'
                            : realPct >= 45
                            ? 'bg-amber-500'
                            : 'bg-rose-500';

                        return (
                          <div
                            key={win.id}
                            className={`rounded-2xl border p-5 flex flex-col justify-between gap-4 transition-colors ${
                              isAuditOpen
                                ? 'border-sky-500/70 bg-sky-50/60 dark:bg-sky-950/35'
                                : 'border-slate-300/75 dark:border-white/12 bg-slate-50/55 dark:bg-slate-950/35 hover:border-slate-400/75 dark:hover:border-white/25'
                            }`}
                          >
                            <div className="space-y-3.5">
                              {/* Unboxed metadata & percentage pair */}
                              <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                                    Window 0{win.rank}
                                    <span className="mx-1.5" aria-hidden="true">·</span>
                                    {win.startDate} to {win.endDate}
                                  </div>
                                  <div className="text-base font-bold text-slate-900 dark:text-white mt-1">
                                    {win.mdLord} MD &rsaquo; {win.adLord} AD
                                  </div>
                                </div>

                                <div className="text-right shrink-0 tabular-nums font-mono">
                                  <div className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                                    Ideal {win.idealPct}%
                                  </div>
                                  {realPct !== null && (
                                    <div className={`text-sm font-bold ${alignmentTone}`}>
                                      Real {realPct}%
                                    </div>
                                  )}
                                </div>
                              </div>

                              {/* Clean Ideal vs Real bar */}
                              <div className="space-y-1">
                                <div className="h-1.5 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden relative">
                                  <div
                                    className="absolute inset-y-0 left-0 bg-amber-400/40 dark:bg-amber-300/30 rounded-full"
                                    style={{ width: `${Math.min(100, Math.max(0, win.idealPct))}%` }}
                                  />
                                  {realPct !== null && (
                                    <div
                                      className={`absolute inset-y-0 left-0 ${barColor} rounded-full transition-all duration-300`}
                                      style={{ width: `${Math.min(100, Math.max(0, realPct))}%` }}
                                    />
                                  )}
                                </div>
                                {val?.verdict && (
                                  <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate">
                                    {val.verdict}
                                  </div>
                                )}
                              </div>

                              {/* Structured details */}
                              <div className="space-y-2 text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                                <p>
                                  <span className="font-semibold text-slate-900 dark:text-white">Mesh: </span>
                                  {win.requiredSlowPlanets || win.recipeSummary}
                                </p>
                                {win.retroVsDirectNote && (
                                  <p className="text-slate-600 dark:text-slate-300">
                                    <span className="font-semibold text-slate-900 dark:text-white">Direct / Retro: </span>
                                    {win.retroVsDirectNote}
                                  </p>
                                )}
                                {win.starLordCondition && (
                                  <p className="text-slate-600 dark:text-slate-300">
                                    <span className="font-semibold text-slate-900 dark:text-white">Star-Lord: </span>
                                    {win.starLordCondition}
                                  </p>
                                )}
                              </div>
                            </div>

                            {/* Action Row */}
                            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200/80 dark:border-white/10">
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleValidateSingleWindow(win)}
                                  className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-45 whitespace-nowrap transition"
                                >
                                  {isRunningThis ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <ShieldCheck className="w-3.5 h-3.5" />
                                  )}
                                  <span>
                                    {isRunningThis
                                      ? 'Auditing Sky...'
                                      : val
                                      ? 'Re-Validate'
                                      : 'Validate vs Sky'}
                                  </span>
                                </button>

                                {val && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      isAuditOpen ? setExpandedValidationId(null) : openAuditPanel(win.id)
                                    }
                                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap transition border ${
                                      isAuditOpen
                                        ? 'border-sky-500/60 bg-sky-600/15 text-sky-900 dark:text-sky-100'
                                        : 'border-slate-300/80 dark:border-white/15 text-slate-800 dark:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-white/10'
                                    }`}
                                  >
                                    {isAuditOpen ? 'Close Audit' : 'Read Audit'}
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
                                  className="p-1.5 rounded-lg border border-slate-300/80 dark:border-white/15 text-slate-600 dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-white/10 cursor-pointer"
                                  title="Copy Stage 2 Real-Sky validation prompt"
                                  aria-label="Copy Stage 2 prompt"
                                >
                                  {copiedKey === `val-${win.id}` ? (
                                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Full-Width Spacious Stage 2 Audit Reader */}
                    {expandedWindow && expandedValidation && (
                      <div
                        ref={auditPanelRef}
                        className="rounded-2xl border border-sky-500/45 bg-white/95 dark:bg-slate-950/75 overflow-hidden"
                      >
                        <div className="px-6 py-4 border-b border-slate-200/80 dark:border-white/10 bg-sky-50/70 dark:bg-sky-950/30 flex flex-wrap items-center justify-between gap-3">
                          <div className="space-y-0.5">
                            <div className="text-xs font-mono text-sky-700 dark:text-sky-300 tabular-nums">
                              Real-Sky Audit · Window 0{expandedWindow.rank} · {expandedWindow.startDate} to {expandedWindow.endDate}
                            </div>
                            <h5 className="font-serif text-lg font-semibold text-slate-900 dark:text-white">
                              {expandedWindow.mdLord} MD &rsaquo; {expandedWindow.adLord} AD — Ideal {expandedWindow.idealPct}%
                              {expandedValidation.adjustedPct !== null ? ` → Reality ${expandedValidation.adjustedPct}%` : ''}
                            </h5>
                          </div>
                          <button
                            type="button"
                            onClick={() => setExpandedValidationId(null)}
                            className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-white/10 cursor-pointer"
                            title="Close audit reader"
                            aria-label="Close audit reader"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="px-6 sm:px-10 py-7">
                          <div className="mx-auto max-w-[78ch] space-y-4">
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-300 pb-3 border-b border-slate-200/70 dark:border-white/10 tabular-nums">
                              <span className="font-semibold text-slate-900 dark:text-white">
                                {expandedValidation.verdict}
                              </span>
                              {expandedValidation.peakSubWindow && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>Peak window: {expandedValidation.peakSubWindow}</span>
                                </>
                              )}
                            </div>
                            {renderEditorialMarkdown(expandedValidation.answerMarkdown)}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Stage 1 Full Editorial Blueprint Reading Sheet */}
                <article className="pt-6 border-t border-slate-200/80 dark:border-white/10 space-y-5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h4 className="font-serif text-xl font-semibold text-slate-900 dark:text-white">
                      Stage 1 · Blind Blueprint
                    </h4>
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      <span>{activeSystem === 'kp_system' ? 'KP System' : 'Parashara / Jaimini'}</span>
                      <span aria-hidden="true">·</span>
                      <span>Zero transits</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{activeSlotData.modelUsed}</span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {(activeSlotData.executionTimeMs / 1000).toFixed(1)}s
                      </span>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-slate-200/85 dark:border-white/10 bg-white/90 dark:bg-slate-950/50 px-6 sm:px-10 py-8">
                    <div className="mx-auto max-w-[78ch]">
                      {renderEditorialMarkdown(activeSlotData.displayMarkdown || activeSlotData.answerMarkdown)}
                    </div>
                  </div>
                </article>
              </div>
            ) : activeQuestionItem ? (
              <div className="py-14 text-center space-y-2.5 max-w-lg mx-auto">
                <div className="font-serif text-lg font-semibold text-slate-900 dark:text-white">
                  No blueprint yet for this option
                </div>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  Click <strong>Gemini Stage 1</strong> or <strong>Fable Stage 1</strong> above to generate the{' '}
                  {activeSystem === 'kp_system' ? 'KP System' : 'Parashara / Jaimini'} blind blueprint for this question.
                </p>
              </div>
            ) : null}
          </div>
        </section>
      </div>
    </div>
  );
};
