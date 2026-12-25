import { LLMProviderId } from './llm/types';
import { runNatalDashaAISynthesis } from './natalDashaPromptBuilder';
import type {
  EventClarificationTurn,
  EventThreadProvider,
  ManufacturedEventItem
} from './eventManufacturingBuilder';

/**
 * Resolves the thread provider ('gemini_pro' or 'claude_fable') from an existing
 * event/thread model label or fallback selected provider.
 * Strictly maps to Gemini or Fable as requested.
 */
export function resolveEventThreadProvider(
  modelLabel?: string | null,
  fallbackProvider?: LLMProviderId | null
): EventThreadProvider {
  const m = String(modelLabel || '').toLowerCase();
  if (m.includes('fable') || m.includes('claude') || m.includes('anthropic')) {
    return 'claude_fable';
  }
  if (m.includes('gemini')) {
    return 'gemini_pro';
  }
  if (fallbackProvider === 'claude_fable' || fallbackProvider === 'claude_sonnet' || fallbackProvider === 'claude_haiku') {
    return 'claude_fable';
  }
  return 'gemini_pro';
}

export function getEventThreadProviderLabel(provider: EventThreadProvider): string {
  return provider === 'claude_fable' ? 'Fable' : 'Gemini';
}

/**
 * Returns the locked provider that owns a specific event's clarification thread:
 * 1. Existing thread's initiating turn provider (never switches mid-thread)
 * 2. Event's stored `initiatedByProvider`
 * 3. Inferred from the parent monthly generation `modelLabel`
 * 4. Current selected provider fallback (Gemini or Fable)
 */
export function getLockedProviderForEvent(params: {
  event: ManufacturedEventItem;
  parentModelLabel?: string | null;
  fallbackProvider?: LLMProviderId | null;
}): EventThreadProvider {
  const { event, parentModelLabel, fallbackProvider } = params;
  const firstTurnProvider = event.clarificationThread?.[0]?.provider;
  if (firstTurnProvider === 'claude_fable' || firstTurnProvider === 'gemini_pro') {
    return firstTurnProvider;
  }
  if (event.initiatedByProvider === 'claude_fable' || event.initiatedByProvider === 'gemini_pro') {
    return event.initiatedByProvider;
  }
  return resolveEventThreadProvider(parentModelLabel, fallbackProvider);
}

export interface EventClarificationContext {
  personName: string;
  birthLagna: string;
  janmaRashi: string;
  monthLabel: string;
  dashaLabel: string;
  engineMode: 'standard' | 'classic';
  submittedScenarios?: string[];
  adChamberSummary?: string;
}

export interface RunEventClarificationResult {
  success: boolean;
  cancelled?: boolean;
  providerUsed: EventThreadProvider;
  userTurn?: EventClarificationTurn;
  assistantTurn?: EventClarificationTurn;
  error?: string;
}

export async function runEventClarificationTurn(params: {
  event: ManufacturedEventItem;
  eventKind: 'manifested' | 'inferred';
  context: EventClarificationContext;
  lockedProvider: EventThreadProvider;
  userMessage: string;
  abortSignal?: AbortSignal;
}): Promise<RunEventClarificationResult> {
  const { event, eventKind, context, lockedProvider, userMessage, abortSignal } = params;
  const trimmed = userMessage.trim();
  const thread = Array.isArray(event.clarificationThread) ? event.clarificationThread : [];

  if (!trimmed) {
    return {
      success: false,
      providerUsed: lockedProvider,
      error: 'Please enter a clarification question.'
    };
  }

  const systemInstruction = [
    'You are a Classical Parashara Vedic astrologer answering a user’s clarification question about a specific monthly event forecast (either a manifested event or a context-matched inferred event).',
    'Anchor every sentence to the exact event details, Moon ignition status, trigger mechanism, Dasha-Bhukti-PD context, and any prior clarification turns in this thread.',
    'Be direct, practical, honest about uncertainty or limits, and clearly distinguish concrete timing vs background effort.',
    'Write in crisp, well-structured Markdown (2–4 concise paragraphs or short bullet points). Avoid repeating the entire event description verbatim.'
  ].join(' ');

  const moonStatusLine =
    event.hasMoonSupport || event.latencyStatus === 'acute_moon_triggered'
      ? `Chandra (Moon) Ignition ACTIVE${event.moonWindowDates ? ` (${event.moonWindowDates})` : ''}`
      : 'No in-window Moon transit or 7th aspect (active background effort / less felt)';

  const historyBlock =
    thread.length > 0
      ? [
          '',
          '--- PRIOR CLARIFICATION THREAD ---',
          ...thread.map((t, idx) =>
            `[${idx + 1} · ${t.role === 'user' ? 'USER' : getEventThreadProviderLabel(t.provider).toUpperCase()}]\n${t.content}`
          )
        ].join('\n\n')
      : '';

  const prompt = [
    `Event Clarification Thread (${eventKind === 'inferred' ? 'Inferred Event' : 'Manifested Event'})`,
    `Native: ${context.personName} | Birth Lagna: ${context.birthLagna} | Janma Rashi: ${context.janmaRashi}`,
    `Month: ${context.monthLabel} | Active Dasha: ${context.dashaLabel} | Mode: ${context.engineMode === 'classic' ? 'Classic Overlay (Natal + Dasha + Gochara)' : 'Standard (Gochara & Gates)'}`,
    context.adChamberSummary ? `AD Chamber: ${context.adChamberSummary}` : '',
    '',
    '--- TARGET EVENT ---',
    `Title: ${event.title}`,
    event.portfolio ? `Portfolio: ${event.portfolio}` : '',
    `Probability Score: ${event.probabilityScore}% (${event.isHighProbability ? 'High Likelihood / Acute' : 'Latent / Dormant'})`,
    `Moon Trigger Status: ${moonStatusLine}`,
    event.matchedScenario ? `Matched Scenario: ${event.matchedScenario}` : '',
    event.gateTrigger ? `Trigger Mechanism: ${event.gateTrigger}` : '',
    `Original Narrative:\n${event.narrative}`,
    context.submittedScenarios && context.submittedScenarios.length > 0
      ? `\nUser's Submitted Scenarios:\n${context.submittedScenarios.map(s => `- ${s}`).join('\n')}`
      : '',
    historyBlock,
    '',
    '--- USER CLARIFICATION QUESTION ---',
    trimmed,
    '',
    'Answer directly against this event’s promise, trigger mechanism, Moon window, and prior thread. If the user asks about a "what-if" or additional background constraint, explain clearly whether this event’s likelihood stays, softens, or shifts.'
  ]
    .filter(Boolean)
    .join('\n');

  const res = await runNatalDashaAISynthesis({
    providerId: lockedProvider,
    prompt,
    systemInstruction,
    abortSignal
  });

  if (res.cancelled || abortSignal?.aborted) {
    return {
      success: false,
      cancelled: true,
      providerUsed: lockedProvider,
      error: 'Clarification request cancelled.'
    };
  }

  if (!res.success) {
    return {
      success: false,
      providerUsed: lockedProvider,
      error: res.error || `Failed to get clarification from ${getEventThreadProviderLabel(lockedProvider)}.`
    };
  }

  const nowIso = new Date().toISOString();
  const baseTs = Date.now();
  const userTurn: EventClarificationTurn = {
    id: `eu-${baseTs}`,
    role: 'user',
    content: trimmed,
    provider: lockedProvider,
    createdAt: nowIso
  };
  const assistantTurn: EventClarificationTurn = {
    id: `ea-${baseTs + 1}`,
    role: 'assistant',
    content: res.answerMarkdown,
    provider: lockedProvider,
    modelUsed: res.modelUsed,
    createdAt: new Date().toISOString(),
    executionTimeMs: res.executionTimeMs
  };

  return {
    success: true,
    providerUsed: lockedProvider,
    userTurn,
    assistantTurn
  };
}
