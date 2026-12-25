import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Loader2,
  MessageSquare,
  Send,
  Square,
  Trash2
} from 'lucide-react';
import { LLMProviderId } from '../services/llm/types';
import {
  EventClarificationTurn,
  EventThreadProvider,
  ManufacturedEventItem
} from '../services/eventManufacturingBuilder';
import {
  EventClarificationContext,
  getEventThreadProviderLabel,
  getLockedProviderForEvent,
  runEventClarificationTurn
} from '../services/eventClarificationService';
import { renderEditorialMarkdown } from './ChartLifeHistorySection';

export interface EventClarificationThreadProps {
  event: ManufacturedEventItem;
  eventKind: 'manifested' | 'inferred';
  context: EventClarificationContext;
  parentModelLabel?: string | null;
  fallbackProvider?: LLMProviderId | null;
  onThreadUpdated: (
    eventId: string,
    provider: EventThreadProvider,
    nextThread: EventClarificationTurn[]
  ) => void;
}

const MANIFESTED_STARTERS = [
  'Why is this event rated at this probability score?',
  'What real-world sign would confirm this trigger is unfolding?',
  'What if I delay or change approach during this window?'
];

const INFERRED_STARTERS = [
  'How does this exact planetary trigger connect to my scenario?',
  'Does the Moon timing here accelerate or soften the outcome?',
  'What constraint or action could shift this inferred outcome?'
];

function formatShortTime(iso?: string): string {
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

export const EventClarificationThread: React.FC<EventClarificationThreadProps> = ({
  event,
  eventKind,
  context,
  parentModelLabel,
  fallbackProvider,
  onThreadUpdated
}) => {
  const thread = Array.isArray(event.clarificationThread) ? event.clarificationThread : [];
  const exchangeCount = Math.floor(thread.length / 2);

  const lockedProvider = getLockedProviderForEvent({
    event,
    parentModelLabel,
    fallbackProvider
  });
  const providerLabel = getEventThreadProviderLabel(lockedProvider);
  const isFable = lockedProvider === 'claude_fable';

  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [draft, setDraft] = useState<string>('');
  const [pendingUserTurn, setPendingUserTurn] = useState<EventClarificationTurn | null>(null);
  const [isSending, setIsSending] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);

  const abortRef = useRef<AbortController | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (isOpen && (thread.length > 0 || pendingUserTurn)) {
      endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [isOpen, thread.length, pendingUserTurn]);

  const starters = eventKind === 'inferred' ? INFERRED_STARTERS : MANIFESTED_STARTERS;
  const displayedTurns = pendingUserTurn ? [...thread, pendingUserTurn] : thread;

  const handleSend = async (explicitText?: string) => {
    const message = (explicitText ?? draft).trim();
    if (!message || isSending) return;

    setError(null);
    setConfirmClear(false);
    setIsSending(true);
    setDraft('');

    const optimistic: EventClarificationTurn = {
      id: `pending-${Date.now()}`,
      role: 'user',
      content: message,
      provider: lockedProvider,
      createdAt: new Date().toISOString()
    };
    setPendingUserTurn(optimistic);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await runEventClarificationTurn({
        event,
        eventKind,
        context,
        lockedProvider,
        userMessage: message,
        abortSignal: controller.signal
      });

      if (res.cancelled || controller.signal.aborted) {
        setDraft(message);
        return;
      }

      if (!res.success || !res.userTurn || !res.assistantTurn) {
        setError(res.error || `Could not get a reply from ${providerLabel}.`);
        setDraft(message);
        return;
      }

      const nextThread = [...thread, res.userTurn, res.assistantTurn];
      onThreadUpdated(event.id, res.providerUsed, nextThread);
    } catch (err: any) {
      if (!controller.signal.aborted) {
        setError(err?.message || 'Unexpected error while asking clarification.');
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

  const handleCopyThread = async () => {
    const header = `${eventKind === 'inferred' ? 'Inferred' : 'Manifested'} Event: ${event.title} (${providerLabel} thread)`;
    const body = thread
      .map(t => `[${t.role === 'user' ? 'YOU' : providerLabel.toUpperCase()}]\n${t.content}`)
      .join('\n\n---\n\n');
    try {
      await navigator.clipboard.writeText(`${header}\n\n${body}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {}
  };

  const handleClear = () => {
    onThreadUpdated(event.id, lockedProvider, []);
    setConfirmClear(false);
    setError(null);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  return (
    <div className="pt-2 border-t border-slate-200/70 dark:border-white/10">
      {/* Compact Toggle Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setIsOpen(prev => !prev)}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition cursor-pointer ${
            isOpen || exchangeCount > 0
              ? isFable
                ? 'bg-purple-500/15 border-purple-500/40 text-purple-800 dark:text-purple-200'
                : 'bg-sky-500/15 border-sky-500/40 text-sky-800 dark:text-sky-200'
              : 'glass-control text-slate-700 dark:text-slate-200 hover:border-sky-400/50'
          }`}
        >
          <MessageSquare className="w-3.5 h-3.5" />
          <span>{exchangeCount > 0 ? `Clarify (${exchangeCount})` : 'Ask / Clarify'}</span>
          {isOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
        </button>

        <span
          className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border ${
            isFable
              ? 'bg-purple-500/12 border-purple-500/35 text-purple-700 dark:text-purple-300'
              : 'bg-sky-500/12 border-sky-500/35 text-sky-700 dark:text-sky-300'
          }`}
          title={`This event thread is resolved by ${providerLabel}`}
        >
          {thread.length > 0 ? `Thread locked · ${providerLabel}` : `Resolves via ${providerLabel}`}
        </span>
      </div>

      {/* Collapsible Thread Body */}
      {isOpen && (
        <div className="mt-2.5 rounded-xl border border-slate-200/85 dark:border-white/12 bg-slate-50/75 dark:bg-slate-950/55 overflow-hidden">
          {/* Header */}
          <div className="px-3 py-2 border-b border-slate-200/70 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
            <span className="text-slate-600 dark:text-slate-300 font-medium">
              Clarification anchored to this {eventKind === 'inferred' ? 'inferred' : 'manifested'} event ·{' '}
              <strong className={isFable ? 'text-purple-700 dark:text-purple-300' : 'text-sky-700 dark:text-sky-300'}>
                {providerLabel}
              </strong>
            </span>

            {thread.length > 0 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleCopyThread()}
                  className="px-2 py-0.5 rounded border border-slate-300/70 dark:border-white/15 text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-white/10 inline-flex items-center gap-1 cursor-pointer"
                >
                  {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
                {!confirmClear ? (
                  <button
                    type="button"
                    disabled={isSending}
                    onClick={() => setConfirmClear(true)}
                    className="px-2 py-0.5 rounded border border-slate-300/70 dark:border-white/15 text-rose-600 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/35 inline-flex items-center gap-1 cursor-pointer disabled:opacity-45"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Clear</span>
                  </button>
                ) : (
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={handleClear}
                      className="px-2 py-0.5 rounded bg-rose-600 text-white font-semibold cursor-pointer"
                    >
                      Confirm
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClear(false)}
                      className="px-2 py-0.5 rounded border border-slate-300/70 dark:border-white/15 text-slate-600 dark:text-slate-300 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Messages */}
          {displayedTurns.length > 0 && (
            <div className="p-3 space-y-2.5 max-h-[340px] overflow-y-auto">
              {displayedTurns.map(turn => {
                if (turn.role === 'user') {
                  return (
                    <div key={turn.id} className="flex justify-end">
                      <div
                        className={`max-w-[90%] rounded-xl rounded-tr-sm px-3 py-2 border bg-sky-600/10 dark:bg-sky-500/18 border-sky-500/25 space-y-1 ${
                          turn.id.startsWith('pending-') ? 'opacity-75' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500 dark:text-slate-400">
                          <span className="font-semibold text-sky-800 dark:text-sky-300">You</span>
                          <span className="tabular-nums">{formatShortTime(turn.createdAt)}</span>
                        </div>
                        <p className="text-[11.5px] leading-relaxed text-slate-900 dark:text-slate-100 whitespace-pre-wrap break-words">
                          {turn.content}
                        </p>
                      </div>
                    </div>
                  );
                }

                const turnIsFable = turn.provider === 'claude_fable';
                return (
                  <div key={turn.id} className="flex justify-start">
                    <div className="w-full max-w-[96%] rounded-xl rounded-tl-sm border border-slate-200/85 dark:border-white/10 bg-white dark:bg-slate-900/70 px-3 py-2.5 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500 dark:text-slate-400 border-b border-slate-200/60 dark:border-white/8 pb-1">
                        <span
                          className={`font-bold ${
                            turnIsFable ? 'text-purple-700 dark:text-purple-300' : 'text-sky-700 dark:text-sky-300'
                          }`}
                        >
                          {getEventThreadProviderLabel(turn.provider)}
                          {turn.modelUsed ? ` · ${turn.modelUsed}` : ''}
                        </span>
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          {turn.executionTimeMs != null && (
                            <>
                              <Clock className="w-2.5 h-2.5" />
                              <span>{(turn.executionTimeMs / 1000).toFixed(1)}s ·</span>
                            </>
                          )}
                          <span>{formatShortTime(turn.createdAt)}</span>
                        </span>
                      </div>
                      <div className="text-[11.5px] leading-relaxed text-slate-800 dark:text-slate-100">
                        {renderEditorialMarkdown(turn.content)}
                      </div>
                    </div>
                  </div>
                );
              })}

              {isSending && (
                <div className="flex justify-start">
                  <div className="rounded-xl rounded-tl-sm border border-sky-500/25 bg-sky-50/70 dark:bg-sky-950/30 px-3 py-2 inline-flex items-center gap-2 text-[11px] text-sky-800 dark:text-sky-200">
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    <span>Asking {providerLabel} to clarify this event...</span>
                  </div>
                </div>
              )}

              <div ref={endRef} />
            </div>
          )}

          {/* Composer */}
          <div className="p-3 border-t border-slate-200/70 dark:border-white/10 space-y-2">
            {/* Starter Chips */}
            {thread.length === 0 && (
              <div className="flex flex-wrap gap-1.5">
                {starters.map(chip => (
                  <button
                    key={chip}
                    type="button"
                    disabled={isSending}
                    onClick={() => {
                      setDraft(chip);
                      textareaRef.current?.focus();
                    }}
                    className="text-left text-[10.5px] leading-snug px-2 py-1 rounded-lg border border-slate-200/90 dark:border-white/10 bg-white/80 dark:bg-slate-900/45 text-slate-600 dark:text-slate-300 hover:border-sky-400/60 hover:text-slate-900 dark:hover:text-white transition cursor-pointer disabled:opacity-45"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            )}

            {error && (
              <div className="rounded-lg border border-rose-500/35 bg-rose-50/80 dark:bg-rose-950/35 px-2.5 py-1.5 flex items-start gap-1.5 text-[11px] text-rose-800 dark:text-rose-200">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex items-end gap-2">
              <textarea
                ref={textareaRef}
                value={draft}
                onChange={e => setDraft(e.target.value)}
                onKeyDown={handleKeyDown}
                disabled={isSending}
                rows={2}
                placeholder={`Ask ${providerLabel} for clarification on this ${eventKind} event...`}
                className="flex-1 rounded-lg border border-slate-300/85 dark:border-white/15 bg-white dark:bg-slate-950/75 px-2.5 py-1.5 text-[11.5px] leading-relaxed text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500/35 focus:border-sky-500 resize-y disabled:opacity-55"
              />
              {isSending ? (
                <button
                  type="button"
                  onClick={handleCancel}
                  className="px-3 py-2 rounded-lg border border-rose-500/40 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Square className="w-3 h-3 fill-current" />
                  <span>Stop</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!draft.trim()}
                  onClick={() => void handleSend()}
                  className={`px-3 py-2 rounded-lg text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-45 shadow-sm transition ${
                    isFable
                      ? 'bg-purple-600 hover:bg-purple-500'
                      : 'bg-sky-600 hover:bg-sky-500'
                  }`}
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Ask</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
