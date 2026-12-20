import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Clock,
  Copy,
  HelpCircle,
  Layers,
  Loader2,
  MessageSquare,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Trash2
} from 'lucide-react';
import { DashaIntervalItem } from '../data/apiService';
import { NatalPlacement, PersonMaster } from '../data/horoscopeData';
import { NatalV1EnrichmentInput } from '../services/natalDashaPromiseEngine';
import {
  formatGeneralPromptForCopy,
  GeneralQuestionProviderId,
  GeneralQuestionSlotResult,
  GeneralQuestionSystemId,
  runVerdictChatTurn,
  SavedGeneralQuestionItem,
  VerdictChatIntent,
  VerdictChatTurn,
  VerdictShiftStatus
} from '../services/generalQuestionMeshService';
import { renderEditorialMarkdown } from './ChartLifeHistorySection';

export interface QuestionVerdictChatProps {
  personId: string;
  profile: Partial<PersonMaster> & { person_id: string };
  placements: NatalPlacement[];
  apiIntervals?: DashaIntervalItem[];
  enrichment?: NatalV1EnrichmentInput;
  ensureLifelineBundle?: () => Promise<{
    intervals?: DashaIntervalItem[];
    enrich?: NatalV1EnrichmentInput;
    prof: Partial<PersonMaster> & { person_id: string };
    plac: NatalPlacement[];
  }>;
  systemId: GeneralQuestionSystemId;
  providerId: GeneralQuestionProviderId;
  questionItem: SavedGeneralQuestionItem;
  slotData: GeneralQuestionSlotResult;
  compactReportClass?: string;
  disabled?: boolean;
  onThreadUpdated: (nextThread: VerdictChatTurn[]) => Promise<void> | void;
  focusSignal?: number;
}

const INTENT_OPTIONS: Array<{
  id: VerdictChatIntent;
  label: string;
  shortLabel: string;
  placeholder: string;
  icon: React.FC<{ className?: string }>;
}> = [
  {
    id: 'more_info',
    label: 'Add Background Info',
    shortLabel: 'Background Info',
    placeholder:
      'Share real-world context (current status, delays, prior offers, constraints, family factors) and ask if the verdict still stays...',
    icon: Layers
  },
  {
    id: 'what_if',
    label: 'What-If Scenario',
    shortLabel: 'What-If Scenario',
    placeholder:
      'Test a subclass or alternative path — e.g., "What if I wait 6 months?" or "What if I choose option A over option B?"...',
    icon: Sparkles
  },
  {
    id: 'clarify',
    label: 'Clarify Verdict',
    shortLabel: 'Clarity Check',
    placeholder:
      'Ask for deeper clarity on why the verdict landed this way, which planet or house is decisive, or what weak point matters most...',
    icon: HelpCircle
  }
];

function getStarterChips(intent: VerdictChatIntent, isContextual: boolean): string[] {
  if (intent === 'more_info') {
    return isContextual
      ? [
          'I have already started taking concrete steps on this—does the 2-year verdict stay the same or strengthen?',
          'Here is a constraint I did not mention earlier: things have been delayed for months. Does this still hold as a Yes/No?',
          'Another person or institution is involved in approving this. Does that change the weightage?'
        ]
      : [
          'In real life this area has been consistently delayed or blocked before. Does your lifetime verdict still hold?',
          'I am willing to relocate or adjust my approach significantly. Does that unlock a stronger window?',
          'My family or financial baseline already supports half of this—how does that refine the verdict?'
        ];
  }
  if (intent === 'what_if') {
    return isContextual
      ? [
          'What if I push hard in the first half of the 2-year window vs. waiting for the peak window?',
          'What if I scale this down to a smaller first step instead of going all in?',
          'What if an unexpected offer or detour comes up—should I take it or hold out?'
        ]
      : [
          'What if I attempt this during a secondary window instead of waiting for the top promise window?',
          'What if I pursue this through partnership rather than going solo?',
          'What if I change strategy or geography to reduce the blocking planet’s friction?'
        ];
  }
  return isContextual
    ? [
        'Which single factor in the 100-point weightage is holding the score back the most?',
        'Explain the practical difference between the peak trigger window and the rest of the 2-year stack.',
        'What concrete real-world sign would confirm this is leaning toward the positive side?'
      ]
    : [
        'Why is this particular Dasha-Bhukti stronger than the others in my chart?',
        'What is the main deal-breaker condition that could reduce delivery even in a strong promise window?',
        'How should I read the gap between Stage 1 promise and Stage 2 real-sky delivery here?'
      ];
}

function getIntentShortLabel(intent?: VerdictChatIntent): string {
  const found = INTENT_OPTIONS.find(o => o.id === intent);
  return found ? found.shortLabel : 'Follow-Up';
}

function getShiftMeta(shift?: VerdictShiftStatus | null): {
  label: string;
  className: string;
} | null {
  if (!shift) return null;
  if (shift === 'STAYS') {
    return {
      label: 'Verdict Stays',
      className:
        'bg-emerald-500/12 text-emerald-800 dark:text-emerald-300 border-emerald-500/30'
    };
  }
  if (shift === 'REFINED') {
    return {
      label: 'Verdict Refined',
      className:
        'bg-amber-500/12 text-amber-800 dark:text-amber-300 border-amber-500/30'
    };
  }
  return {
    label: 'Verdict Shifted',
    className:
      'bg-rose-500/12 text-rose-800 dark:text-rose-300 border-rose-500/30'
  };
}

function formatTurnTime(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  });
}

export const QuestionVerdictChat: React.FC<QuestionVerdictChatProps> = ({
  personId,
  profile,
  placements,
  apiIntervals,
  enrichment,
  ensureLifelineBundle,
  systemId,
  providerId,
  questionItem,
  slotData,
  compactReportClass = '',
  disabled = false,
  onThreadUpdated,
  focusSignal = 0
}) => {
  const isContextual = questionItem.questionMode === 'contextual';
  const systemLabel = systemId === 'kp_system' ? 'KP System' : 'Parashara / Jaimini';
  const providerLabel = providerId === 'claude_fable' ? 'Fable' : 'Gemini';

  const thread = useMemo<VerdictChatTurn[]>(
    () => (Array.isArray(slotData.chatThread) ? slotData.chatThread : []),
    [slotData.chatThread]
  );

  const [intent, setIntent] = useState<VerdictChatIntent>('more_info');
  const [draft, setDraft] = useState('');
  const [pendingUserTurn, setPendingUserTurn] = useState<VerdictChatTurn | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [isClearing, setIsClearing] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const prevThreadLenRef = useRef<number>(thread.length);

  // Abort in-flight chat request when switching question/lens or unmounting
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsSending(false);
    setPendingUserTurn(null);
    setChatError(null);
    setConfirmClear(false);
  }, [questionItem.id, systemId, providerId]);

  // Focus textarea when user clicks "Continue in Chat"
  useEffect(() => {
    if (focusSignal > 0) {
      const t = window.setTimeout(() => {
        textareaRef.current?.focus({ preventScroll: true });
      }, 280);
      return () => window.clearTimeout(t);
    }
  }, [focusSignal]);

  // Gently scroll latest turn into view when a new message is added
  useEffect(() => {
    if (thread.length > prevThreadLenRef.current || pendingUserTurn) {
      threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    prevThreadLenRef.current = thread.length;
  }, [thread.length, pendingUserTurn]);

  const activeIntentMeta = INTENT_OPTIONS.find(o => o.id === intent) || INTENT_OPTIONS[0];
  const starterChips = useMemo(() => getStarterChips(intent, isContextual), [intent, isContextual]);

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
    window.setTimeout(() => setCopiedKey(prev => (prev === key ? null : prev)), 2000);
  };

  const handleCopyThread = () => {
    const header = [
      `Question (${isContextual ? 'Contextual 2-Year' : 'General Lifetime'}): ${questionItem.question}`,
      `Lens: ${systemLabel} · ${providerLabel}`,
      slotData.finalVerdict ? `Original Verdict: ${slotData.finalVerdict}` : '',
      '---'
    ]
      .filter(Boolean)
      .join('\n');

    const body = thread
      .map((turn, idx) => {
        if (turn.role === 'user') {
          return `[Turn ${idx + 1} — YOU (${getIntentShortLabel(turn.intentTag)})]\n${turn.content}`;
        }
        const badge = turn.verdictShift
          ? ` | ${turn.verdictShift}${turn.updatedPct != null ? ` ${turn.updatedPct}%` : ''}`
          : '';
        return `[Turn ${idx + 1} — VERDICT CHAT${badge}]\n${turn.content}`;
      })
      .join('\n\n---\n\n');

    void copyText(`${header}\n\n${body}`, 'thread');
  };

  const handleSend = async (explicitText?: string) => {
    const message = (explicitText ?? draft).trim();
    if (!message || isSending || disabled) return;

    setChatError(null);
    setConfirmClear(false);
    setIsSending(true);
    setDraft('');

    const optimisticUser: VerdictChatTurn = {
      id: `pending-${Date.now()}`,
      role: 'user',
      content: message,
      intentTag: intent,
      createdAt: new Date().toISOString()
    };
    setPendingUserTurn(optimisticUser);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      let prof = profile;
      let plac = placements;
      let intervals = apiIntervals;
      let enrich = enrichment;

      if (ensureLifelineBundle) {
        try {
          const bundle = await ensureLifelineBundle();
          prof = bundle.prof;
          plac = bundle.plac;
          intervals = bundle.intervals;
          enrich = bundle.enrich;
        } catch {
          // Fall back to already-mounted props if lifeline bundle fetch fails
        }
      }

      if (controller.signal.aborted) {
        setDraft(message);
        return;
      }

      const res = await runVerdictChatTurn({
        providerId,
        personId,
        systemId,
        questionItem,
        slotData,
        chatHistory: thread,
        userMessage: message,
        intentTag: intent,
        profile: prof,
        placements: plac,
        apiIntervals: intervals,
        enrichment: enrich,
        abortSignal: controller.signal
      });

      if (res.cancelled || controller.signal.aborted) {
        setDraft(message);
        return;
      }

      if (!res.userTurn || !res.assistantTurn) {
        setChatError(res.error || 'Could not generate a follow-up reply. Please try again.');
        setDraft(message);
        return;
      }

      const nextThread = [...thread, res.userTurn, res.assistantTurn];
      await onThreadUpdated(nextThread);
    } catch (err: any) {
      if (!controller.signal.aborted) {
        setChatError(err?.message || 'Unexpected error while continuing the chat.');
        setDraft(message);
      }
    } finally {
      abortRef.current = null;
      setPendingUserTurn(null);
      setIsSending(false);
    }
  };

  const handleCancel = () => {
    abortRef.current?.abort();
  };

  const handleConfirmClear = async () => {
    if (isClearing || isSending) return;
    setIsClearing(true);
    setChatError(null);
    try {
      await onThreadUpdated([]);
      setConfirmClear(false);
    } catch (err: any) {
      setChatError(err?.message || 'Could not clear chat history.');
    } finally {
      setIsClearing(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  const displayedTurns = pendingUserTurn ? [...thread, pendingUserTurn] : thread;
  const exchangeCount = Math.floor(thread.length / 2);

  return (
    <section
      aria-label="Interactive Verdict Follow-Up Chat"
      className="rounded-2xl border border-slate-200/90 dark:border-white/12 bg-white/95 dark:bg-slate-950/60 overflow-hidden shadow-sm"
    >
      {/* Header */}
      <div className="px-5 sm:px-6 py-4 border-b border-slate-200/80 dark:border-white/10 bg-slate-50/80 dark:bg-white/[0.03] flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <MessageSquare className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
            <h4 className="font-serif text-lg font-semibold text-slate-900 dark:text-white leading-snug">
              Continue in Verdict Chat
            </h4>
            <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-sky-500/12 text-sky-800 dark:text-sky-300 border border-sky-500/25">
              {isContextual ? 'Contextual 2-Year' : 'General Lifetime'}
            </span>
            <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-200/70 dark:bg-white/10 text-slate-700 dark:text-slate-300">
              {systemLabel} · {providerLabel}
            </span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed max-w-3xl">
            Continuing thread anchored to this released verdict. Share additional background info, test &ldquo;what-if&rdquo; subclasses, or ask for deeper clarity to see whether the verdict stays, refines, or shifts.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {exchangeCount > 0 && (
            <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mr-1">
              {exchangeCount} {exchangeCount === 1 ? 'exchange' : 'exchanges'}
            </span>
          )}

          {thread.length > 0 && (
            <button
              type="button"
              onClick={handleCopyThread}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300/80 dark:border-white/15 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 inline-flex items-center gap-1.5 cursor-pointer"
            >
              {copiedKey === 'thread' ? (
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedKey === 'thread' ? 'Copied' : 'Copy Thread'}</span>
            </button>
          )}

          {thread.length > 0 && !confirmClear && (
            <button
              type="button"
              disabled={isSending || isClearing || disabled}
              onClick={() => setConfirmClear(true)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300/80 dark:border-white/15 text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/35 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          )}

          {confirmClear && (
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                disabled={isClearing}
                onClick={handleConfirmClear}
                className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {isClearing ? 'Clearing...' : 'Confirm Clear'}
              </button>
              <button
                type="button"
                disabled={isClearing}
                onClick={() => setConfirmClear(false)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300/80 dark:border-white/15 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Verdict Anchor Reminder */}
      {isContextual && slotData.contextualSummary && (
        <div className="px-5 sm:px-6 py-2.5 border-b border-slate-200/70 dark:border-white/8 bg-slate-50/40 dark:bg-white/[0.015] flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-slate-600 dark:text-slate-300">
          <span className="font-semibold text-slate-800 dark:text-slate-100">
            Baseline Verdict: {slotData.contextualSummary.decision} ({slotData.contextualSummary.probabilityPct}%)
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">
            Weightage {slotData.contextualSummary.earnedWeightage}/{slotData.contextualSummary.totalWeightageMax}
          </span>
          <span aria-hidden="true">·</span>
          <span>8-Graha stack (Moon excluded)</span>
        </div>
      )}

      {!isContextual && (slotData.finalVerdict || (slotData.parsedWindows?.length ?? 0) > 0) && (
        <div className="px-5 sm:px-6 py-2.5 border-b border-slate-200/70 dark:border-white/8 bg-slate-50/40 dark:bg-white/[0.015] flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-slate-600 dark:text-slate-300">
          <span className="font-semibold text-slate-800 dark:text-slate-100">
            Anchored to Stage 1 Promise
            {Object.keys(slotData.validationsByWindowId || {}).length > 0
              ? ` + ${Object.keys(slotData.validationsByWindowId || {}).length} Audited Delivery Window(s)`
              : ''}
          </span>
          {slotData.finalVerdict && (
            <>
              <span aria-hidden="true">·</span>
              <span className="truncate max-w-2xl">{slotData.finalVerdict}</span>
            </>
          )}
        </div>
      )}

      {/* Conversation Thread */}
      <div className="px-5 sm:px-6 py-5 space-y-5 max-h-[680px] overflow-y-auto">
        {displayedTurns.length === 0 ? (
          <div className="py-4 text-center space-y-2 max-w-xl mx-auto">
            <div className="text-sm font-medium text-slate-800 dark:text-slate-100">
              No follow-up messages yet
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Every turn remembers the original chart, released verdict, and all earlier messages in this thread. Pick a focus below or tap a starter prompt to begin.
            </p>
          </div>
        ) : (
          displayedTurns.map(turn => {
            if (turn.role === 'user') {
              const isOptimistic = turn.id.startsWith('pending-');
              return (
                <div key={turn.id} className="flex justify-end">
                  <div
                    className={`max-w-[90%] sm:max-w-[78%] rounded-2xl rounded-tr-sm px-4 py-3 border bg-sky-600/10 dark:bg-sky-500/18 border-sky-500/25 space-y-1.5 ${
                      isOptimistic ? 'opacity-80' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3 text-[11px]">
                      <span className="font-semibold text-sky-800 dark:text-sky-300">
                        You · {getIntentShortLabel(turn.intentTag)}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                        {formatTurnTime(turn.createdAt)}
                      </span>
                    </div>
                    <p className="text-[13px] leading-[1.6] text-slate-900 dark:text-slate-100 whitespace-pre-wrap">
                      {turn.content}
                    </p>
                  </div>
                </div>
              );
            }

            const shiftMeta = getShiftMeta(turn.verdictShift);
            return (
              <div key={turn.id} className="flex justify-start">
                <div className="w-full max-w-[96%] sm:max-w-[90%] rounded-2xl rounded-tl-sm border border-slate-200/85 dark:border-white/10 bg-slate-50/70 dark:bg-slate-900/65 px-5 py-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/70 dark:border-white/8">
                    <div className="flex flex-wrap items-center gap-2">
                      {shiftMeta && (
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${shiftMeta.className}`}
                        >
                          {shiftMeta.label}
                          {turn.updatedPct != null ? ` · ${turn.updatedPct}%` : ''}
                        </span>
                      )}
                      {turn.updatedPct != null && !shiftMeta && (
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full border bg-sky-500/12 text-sky-800 dark:text-sky-300 border-sky-500/25 font-mono tabular-nums">
                          Updated: {turn.updatedPct}%
                        </span>
                      )}
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {formatTurnTime(turn.createdAt)}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {turn.modelUsed && <span className="font-mono hidden sm:inline">{turn.modelUsed}</span>}
                      {turn.executionTimeMs != null && (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {(turn.executionTimeMs / 1000).toFixed(1)}s
                        </span>
                      )}
                      {turn.promptUsed && (
                        <button
                          type="button"
                          onClick={() =>
                            void copyText(
                              formatGeneralPromptForCopy(turn.systemInstructionUsed || '', turn.promptUsed || ''),
                              `prompt-${turn.id}`
                            )
                          }
                          title="Copy prompt used for this reply"
                          className="p-1 rounded-md hover:bg-slate-200/70 dark:hover:bg-white/10 text-slate-600 dark:text-slate-300 cursor-pointer"
                        >
                          {copiedKey === `prompt-${turn.id}` ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className={compactReportClass}>
                    {renderEditorialMarkdown(turn.content)}
                  </div>
                </div>
              </div>
            );
          })
        )}

        {isSending && (
          <div className="flex justify-start">
            <div className="rounded-2xl rounded-tl-sm border border-sky-500/25 bg-sky-50/70 dark:bg-sky-950/30 px-4 py-3 inline-flex items-center gap-2.5 text-xs text-sky-900 dark:text-sky-200">
              <Loader2 className="w-4 h-4 animate-spin text-sky-600 dark:text-sky-400 shrink-0" />
              <span>
                Thinking aloud against the chart, released verdict, and thread history...
              </span>
            </div>
          </div>
        )}

        <div ref={threadEndRef} />
      </div>

      {/* Composer */}
      <div className="px-5 sm:px-6 py-4 border-t border-slate-200/80 dark:border-white/10 bg-slate-50/60 dark:bg-white/[0.02] space-y-3">
        {/* Intent Segmented Selector */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mr-1">
            Focus:
          </span>
          {INTENT_OPTIONS.map(opt => {
            const Icon = opt.icon;
            const active = intent === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={isSending || disabled}
                onClick={() => setIntent(opt.id)}
                className={`px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-45 ${
                  active
                    ? 'bg-sky-600 text-white border-sky-500 shadow-sm'
                    : 'bg-white dark:bg-slate-900/60 text-slate-700 dark:text-slate-200 border-slate-300/80 dark:border-white/15 hover:border-sky-400/70'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>

        {/* Clickable Starter Chips */}
        <div className="flex flex-wrap gap-1.5">
          {starterChips.map(chip => (
            <button
              key={chip}
              type="button"
              disabled={isSending || disabled}
              onClick={() => {
                setDraft(chip);
                textareaRef.current?.focus();
              }}
              className="text-left text-[11.5px] leading-snug px-2.5 py-1.5 rounded-lg border border-slate-200/90 dark:border-white/10 bg-white/80 dark:bg-slate-900/40 text-slate-600 dark:text-slate-300 hover:border-sky-400/60 hover:text-slate-900 dark:hover:text-white transition cursor-pointer disabled:opacity-45"
            >
              {chip}
            </button>
          ))}
        </div>

        {chatError && (
          <div className="rounded-xl border border-rose-500/35 bg-rose-50/80 dark:bg-rose-950/35 px-3.5 py-2.5 flex items-start gap-2 text-xs text-rose-800 dark:text-rose-200">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{chatError}</span>
          </div>
        )}

        <div className="space-y-2">
          <textarea
            ref={textareaRef}
            value={draft}
            onChange={e => setDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={isSending || disabled}
            rows={3}
            placeholder={activeIntentMeta.placeholder}
            className="w-full rounded-xl border border-slate-300/90 dark:border-white/15 bg-white dark:bg-slate-950/75 px-3.5 py-2.5 text-[13px] leading-relaxed text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500 resize-y disabled:opacity-55"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {questionItem.isProtected
                ? 'Saved inside this question’s encrypted vault record.'
                : 'Saved automatically with this question.'}
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span>Enter to send, Shift+Enter for new line.</span>
            </div>

            <div className="flex items-center gap-2">
              {isSending ? (
                <button
                  type="button"
                  onClick={handleCancel}
                  className="px-4 py-2 rounded-xl border border-rose-500/40 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Square className="w-3 h-3 fill-current" />
                  <span>Cancel</span>
                </button>
              ) : (
                <>
                  {draft.trim().length > 0 && (
                    <button
                      type="button"
                      onClick={() => setDraft('')}
                      className="px-3 py-2 rounded-xl border border-slate-300/80 dark:border-white/15 text-xs font-medium text-slate-600 dark:text-slate-300 inline-flex items-center gap-1.5 cursor-pointer hover:bg-slate-100 dark:hover:bg-white/10"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!draft.trim() || disabled}
                    onClick={() => void handleSend()}
                    className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 shadow-sm"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Send Follow-Up</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
