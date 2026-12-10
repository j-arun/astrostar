import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Bot,
  Send,
  Lock,
  Cpu,
  RefreshCw,
  Sparkles,
  Database,
  FileCode,
  ExternalLink,
  Copy,
  Check,
  Trash2,
  Download,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  MessageSquare,
  Sliders,
  Compass,
  Globe,
  X
} from 'lucide-react';
import { VedicHouseContext, LLMThreePartNarrative } from '../services/llm/types';
import {
  checkOllamaHealth,
  PREFERRED_VEDIC_14B_MODEL,
  pickPreferredLocalOllamaModel,
  formatLocalModelDisplayName,
  callLocalOllamaGenerate
} from '../services/llm/adapters';
import {
  CachedPredictionSummary,
  CachedPredictionEntry,
  exportCachedEntryJson
} from '../services/predictionCacheService';
import {
  buildDynamicQuestionCards,
  buildCompactReportContextPack,
  DynamicQuestionCard
} from '../services/reportCopilotContext';
import { RichFormattedText } from './PrivatePredictionChatbot';

interface CopilotMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  modelUsed?: string;
  durationMs?: number;
  evalCount?: number;
  promptEvalCount?: number;
  isOfflineFallback?: boolean;
}

export interface PrivateReportCopilotProps {
  activeContext: VedicHouseContext | null;
  activeNarrative: LLMThreePartNarrative | null;
  cachedEntries: CachedPredictionSummary[];
  selectedCacheId: string; // '__live__' or a saved cacheId
  activeCacheEntry?: CachedPredictionEntry | null;
  isLoadingCacheEntry?: boolean;
  onSelectCachedPrediction: (cacheId: string) => void;
  onRefreshCacheList: () => void;
}

const ENDPOINT_STORAGE_KEY = 'astro_copilot_ollama_endpoint';
const MODEL_STORAGE_KEY = 'astro_copilot_ollama_model';
const CTX_STORAGE_KEY = 'astro_copilot_ollama_num_ctx';

function pickPreferredInstalledModel(models: string[], current: string): string {
  return pickPreferredLocalOllamaModel(models, current);
}

function buildOfflineDeterministicFallback(
  context: VedicHouseContext | null,
  narrative: LLMThreePartNarrative | null,
  question: string,
  errorDetail: string
): string {
  const qLower = question.toLowerCase();
  const lines: string[] = [];
  lines.push(`### Local Ollama Unreachable (${errorDetail})`);
  lines.push(
    `Start Ollama with CORS enabled so this browser session can reach your private model:\n` +
    `\`OLLAMA_ORIGINS="*" ollama serve\``
  );
  lines.push(`---`);
  lines.push(`### Grounded Reference From Cached Prediction JSON`);

  if (narrative?.summarySentence) {
    lines.push(`**Bottom-Line Report Synthesis (${narrative.peakDateRange || 'Active Window'}):** ${narrative.summarySentence}`);
  }

  if (context?.vedicSpecialEvents?.consolidatedOneLiner) {
    lines.push(`**Parivartana / Neecha Bhanga / Retrograde Stations:** ${context.vedicSpecialEvents.consolidatedOneLiner}`);
  }

  const scenarios = narrative?.supplementaryScenarios || [];
  const matchedScenarios = scenarios.filter(sc => {
    if (qLower.includes('job') || qLower.includes('career') || qLower.includes('promot') || qLower.includes('work')) {
      return sc.id === 'career_job';
    }
    if (qLower.includes('love') || qLower.includes('girl') || qLower.includes('boy') || qLower.includes('marri') || qLower.includes('relation') || qLower.includes('crush')) {
      return sc.id === 'love_romance';
    }
    if (qLower.includes('money') || qLower.includes('finan') || qLower.includes('loan') || qLower.includes('invest')) {
      return sc.id === 'finance_wealth';
    }
    if (qLower.includes('health') || qLower.includes('stress') || qLower.includes('sick')) {
      return sc.id === 'health_vitality';
    }
    if (qLower.includes('home') || qLower.includes('house') || qLower.includes('family') || qLower.includes('mother')) {
      return sc.id === 'family_home';
    }
    return false;
  });

  const displayScenarios = matchedScenarios.length > 0 ? matchedScenarios : scenarios.slice(0, 3);
  displayScenarios.forEach(sc => {
    lines.push(`#### ${sc.title} — ${sc.verdict} (${sc.confidenceScore}% | ${sc.timingWindow})`);
    lines.push(`- **Reasoning:** ${sc.astrologicalReasoning}`);
    lines.push(`- **Guidance:** ${sc.practicalGuidance}`);
    if (sc.crushStatusInference?.existingCrushTrajectory) {
      lines.push(`- **Relationship Trajectory:** ${sc.crushStatusInference.existingCrushTrajectory}`);
    }
    if (sc.employmentStatusInference?.inferenceReasoning) {
      lines.push(`- **Career Inference:** ${sc.employmentStatusInference.inferenceReasoning}`);
    }
  });

  if (narrative?.predictedSpecificEvents && narrative.predictedSpecificEvents.length > 0) {
    lines.push(`#### Specific Predicted Events in Cache`);
    narrative.predictedSpecificEvents.slice(0, 4).forEach(ev => {
      lines.push(`- **${ev.eventTitle}** (${ev.projectedWindow} • ${ev.likelihood}): ${ev.concreteImplication}`);
    });
  }

  return lines.join('\n\n');
}

export const PrivateReportCopilot: React.FC<PrivateReportCopilotProps> = ({
  activeContext,
  activeNarrative,
  cachedEntries,
  selectedCacheId,
  activeCacheEntry,
  isLoadingCacheEntry = false,
  onSelectCachedPrediction,
  onRefreshCacheList
}) => {
  const [ollamaEndpoint, setOllamaEndpoint] = useState<string>(() => {
    if (typeof window === 'undefined') return 'http://localhost:11434';
    return localStorage.getItem(ENDPOINT_STORAGE_KEY) || localStorage.getItem('astro_ollama_endpoint') || 'http://localhost:11434';
  });

  const [selectedModel, setSelectedModel] = useState<string>(() => {
    if (typeof window === 'undefined') return PREFERRED_VEDIC_14B_MODEL;
    return localStorage.getItem(MODEL_STORAGE_KEY) || localStorage.getItem('astro_ollama_model') || PREFERRED_VEDIC_14B_MODEL;
  });

  const [responseLanguage, setResponseLanguage] = useState<'en' | 'ta'>(() => {
    if (typeof window === 'undefined') return 'en';
    return localStorage.getItem('astro_qa_language') === 'ta' ? 'ta' : 'en';
  });
  const [customModelOverride, setCustomModelOverride] = useState<string>('');
  const [numCtx, setNumCtx] = useState<number>(() => {
    if (typeof window === 'undefined') return 16384;
    const saved = parseInt(localStorage.getItem(CTX_STORAGE_KEY) || '16384', 10);
    return Number.isFinite(saved) && saved >= 4096 ? saved : 16384;
  });
  const [temperature, setTemperature] = useState<number>(0.3);

  const [ollamaHealth, setOllamaHealth] = useState<{
    checking: boolean;
    isOnline: boolean;
    models: string[];
    error?: string;
  }>({ checking: false, isOnline: false, models: [] });

  const [showCacheInspector, setShowCacheInspector] = useState<boolean>(false);
  const [cacheInspectorTab, setCacheInspectorTab] = useState<'pack' | 'json'>('pack');
  const [showSettingsDrawer, setShowSettingsDrawer] = useState<boolean>(false);
  const [questionInput, setQuestionInput] = useState<string>('');
  const [messages, setMessages] = useState<CopilotMessage[]>([]);
  const [isAsking, setIsAsking] = useState<boolean>(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const threadEndRef = useRef<HTMLDivElement>(null);

  const dynamicCards = useMemo<DynamicQuestionCard[]>(() => {
    return buildDynamicQuestionCards(activeContext, activeNarrative);
  }, [activeContext, activeNarrative]);

  const effectiveModel = (customModelOverride.trim() || selectedModel.trim() || PREFERRED_VEDIC_14B_MODEL);

  const scanOllama = async (endpointOverride?: string) => {
    const ep = (endpointOverride || ollamaEndpoint).trim().replace(/\/+$/, '');
    setOllamaHealth(prev => ({ ...prev, checking: true }));
    const res = await checkOllamaHealth(ep);
    setOllamaHealth({
      checking: false,
      isOnline: res.isOnline,
      models: res.models || [],
      error: res.error
    });
    if (res.isOnline && res.models.length > 0) {
      const savedExplicit = typeof window !== 'undefined' ? localStorage.getItem(MODEL_STORAGE_KEY) : null;
      if (!savedExplicit || !res.models.includes(savedExplicit)) {
        const picked = pickPreferredInstalledModel(res.models, selectedModel);
        setSelectedModel(picked);
        try {
          localStorage.setItem(MODEL_STORAGE_KEY, picked);
        } catch {}
      }
    }
  };

  useEffect(() => {
    scanOllama();
  }, []);

  // Scroll to newest reply inside chat box
  useEffect(() => {
    if (messages.length > 0) {
      threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [messages.length, isAsking]);

  const handleSelectSuggestionCard = (card: DynamicQuestionCard) => {
    setQuestionInput(card.promptTemplate);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        const len = card.promptTemplate.length;
        el.setSelectionRange(len, len);
      }
    });
  };

  const abortControllerRef = useRef<AbortController | null>(null);

  const handleCancelAsking = () => {
    if (abortControllerRef.current) {
      try {
        abortControllerRef.current.abort();
      } catch {}
      abortControllerRef.current = null;
    }
    setIsAsking(false);
  };

  const handleAskPrivateLLM = async (
    e?: React.FormEvent,
    overrideQuestion?: string
  ) => {
    if (e) e.preventDefault();
    const trimmed = (overrideQuestion !== undefined ? overrideQuestion : questionInput).trim();
    if (!trimmed || isAsking) return;

    if (abortControllerRef.current) {
      try {
        abortControllerRef.current.abort();
      } catch {}
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    const userMsg: CopilotMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: trimmed,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setQuestionInput('');
    setIsAsking(true);

    const startMs = performance.now();
    const cleanEndpoint = ollamaEndpoint.trim().replace(/\/+$/, '');

    try {
      const compactContextPack = buildCompactReportContextPack(
        activeContext,
        activeNarrative,
        trimmed,
        {
          promptSent: activeCacheEntry?.promptSent || activeNarrative?.promptSent,
          cacheTitle: activeCacheEntry?.title,
          providerLabel: activeCacheEntry?.providerUsed
        }
      );

      const priorTurns = nextHistory
        .slice(-5, -1)
        .map(m => `${m.role === 'user' ? 'USER QUESTION' : 'PRIVATE ASTROLOGER'}: ${m.text}`)
        .join('\n\n');

      const languageDirective =
        responseLanguage === 'ta'
          ? `5. LANGUAGE: Respond in clear Tamil (தமிழ்) script.`
          : `5. LANGUAGE: Strictly respond in clear, fluent English. Use English zodiac signs (Aries..Pisces) and English planet names (Sun..Ketu); do not use Tamil script or regional Tamil sign names.`;

      const unifiedSystemSection = [
        `You are a private, on-premise Classical Parashara Vedic Astrologer & Personal Decision Advisor.`,
        `CRITICAL RULES:`,
        `1. Stay strictly grounded in the provided REPORT DATA, DASHA TRIAD, SPECIAL VEDIC EVENTS, and GOCHARA TRANSITS.`,
        `2. Explicitly cite exact planetary placements, houses (both from Lagna for lived reality and from Moon for mental/emotional experience), Dasha lords, and date ranges.`,
        languageDirective
      ].join('\n');

      const dynamicPrompt = [
        `[CACHED VEDIC REPORT & EPHEMERIS SUMMARY]\n${compactContextPack.slice(0, 6200)}`,
        priorTurns ? `\n[PRIOR FOLLOW-UP CONVERSATION]\n${priorTurns.slice(0, 900)}` : '',
        `\n[USER QUESTION]\n${trimmed}`
      ]
        .filter(Boolean)
        .join('\n')
        .slice(0, 7600);

      const fullPrompt = `[SYSTEM INSTRUCTIONS]\n${unifiedSystemSection}\n\n${dynamicPrompt}\n\nRespond clearly in structured Markdown:`;

      const data = await callLocalOllamaGenerate({
        endpoint: cleanEndpoint,
        model: effectiveModel,
        prompt: fullPrompt,
        keep_alive: '5m',
        options: {
          num_ctx: numCtx,
          temperature,
          num_predict: 1600
        },
        abortSignal: controller.signal
      });

      if (controller.signal.aborted) return;

      const elapsed = Math.round(performance.now() - startMs);
      const replyText = (data?.response || '').trim();

      if (!replyText) {
        throw new Error('Ollama returned an empty response.');
      }

      setMessages(prev => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          text: replyText,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          modelUsed: `${formatLocalModelDisplayName(data?.model || effectiveModel)} [${responseLanguage === 'ta' ? 'TA' : 'EN'}]`,
          durationMs: elapsed,
          evalCount: data?.eval_count,
          promptEvalCount: data?.prompt_eval_count
        }
      ]);
    } catch (err: any) {
      if (err?.name === 'AbortError' || controller.signal.aborted) {
        return;
      }
      const elapsed = Math.round(performance.now() - startMs);
      const errMsg = err?.message || 'Connection failed';
      setMessages(prev => [
        ...prev,
        {
          id: `a_err_${Date.now()}`,
          role: 'assistant',
          text: buildOfflineDeterministicFallback(activeContext, activeNarrative, trimmed, errMsg),
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          modelUsed: 'Offline Cached Report Reader',
          durationMs: elapsed,
          isOfflineFallback: true
        }
      ]);
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      setIsAsking(false);
    }
  };

  const handleCopyMessage = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleDownloadTranscript = () => {
    if (messages.length === 0) return;
    const header = [
      `# Private Local LLM Q&A Session`,
      `- Active Report: ${activeCacheEntry?.title || (activeContext?.isMultiYearPrediction ? 'Multi-Year Prediction' : 'Monthly Prediction')}`,
      `- Local Model: ${effectiveModel} (${ollamaEndpoint})`,
      `- Exported: ${new Date().toISOString()}`,
      `---\n`
    ].join('\n');

    const body = messages
      .map(m => `## ${m.role === 'user' ? 'Question' : `Answer (${m.modelUsed || effectiveModel})`} [${m.timestamp}]\n\n${m.text}`)
      .join('\n\n---\n\n');

    const blob = new Blob([header + body], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Vedic_Private_Copilot_QA_${new Date().toISOString().slice(0, 10)}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const cachePromptPreview = activeCacheEntry?.promptSent || activeNarrative?.promptSent || '';
  const cacheHtmlUrl = activeCacheEntry?.htmlUrl;

  return (
    <div className="glass-panel rounded-2xl border-purple-500/35 overflow-hidden text-xs">
      {/* COPILOT HEADER */}
      <div className="glass-header-slab px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl glass-control flex items-center justify-center text-purple-700 dark:text-purple-300">
            <Lock className="w-4 h-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-sm font-extrabold text-slate-900 dark:text-white tracking-tight">
                Private Local LLM Report Copilot (On-Premise Q&amp;A)
              </h4>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border ${
                  ollamaHealth.isOnline
                    ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/40'
                    : 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/40'
                }`}
              >
                {ollamaHealth.checking
                  ? 'Scanning Ollama...'
                  : ollamaHealth.isOnline
                  ? `Ollama Online (${ollamaHealth.models.length} models)`
                  : 'Ollama Offline'}
              </span>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
              Reads the cached prediction JSON, HTML dossier &amp; original prompt locally so personal life questions never leave your machine.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => scanOllama()}
            disabled={ollamaHealth.checking}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg glass-control text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white font-semibold transition cursor-pointer"
            title="Rescan local Ollama models on port 11434"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-purple-700 dark:text-purple-300 ${ollamaHealth.checking ? 'animate-spin' : ''}`} />
            <span>Scan Models</span>
          </button>

          <button
            type="button"
            onClick={() => setShowSettingsDrawer(prev => !prev)}
            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg border font-semibold transition cursor-pointer ${
              showSettingsDrawer
                ? 'bg-purple-500/20 text-purple-800 dark:text-purple-200 border-purple-500/50'
                : 'glass-control text-slate-700 dark:text-slate-200'
            }`}
            title="Configure Ollama URL, Context Length (num_ctx), and Custom Model Tag"
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Engine Config</span>
          </button>

          <button
            type="button"
            onClick={() => setShowCacheInspector(prev => !prev)}
            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg border font-semibold transition cursor-pointer ${
              showCacheInspector
                ? 'bg-amber-500/20 text-amber-800 dark:text-amber-200 border-amber-500/50'
                : 'glass-control text-amber-800 dark:text-amber-300'
            }`}
            title="Inspect the cached JSON + HTML + Prompt backing this local Q&A"
          >
            <Database className="w-3.5 h-3.5" />
            <span>Inspect Cache</span>
            {showCacheInspector ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>
        </div>
      </div>

      {/* MODEL + UNIFIED CACHE SWITCHER BAR */}
      <div className="glass-subpanel border-x-0 border-t-0 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        {/* Local Model Selector */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold text-purple-800 dark:text-purple-300 flex items-center gap-1">
            <Cpu className="w-3.5 h-3.5" />
            <span>Local Model:</span>
          </span>
          {ollamaHealth.models.length > 0 ? (
            <select
              value={selectedModel}
              onChange={e => {
                const val = e.target.value;
                setSelectedModel(val);
                setCustomModelOverride('');
                try {
                  localStorage.setItem(MODEL_STORAGE_KEY, val);
                } catch {}
              }}
              className="glass-control border-purple-500/40 rounded-lg px-2.5 py-1 text-xs font-mono font-bold text-amber-800 dark:text-amber-300 focus:outline-none cursor-pointer"
            >
              {ollamaHealth.models.map(m => (
                <option key={m} value={m} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                  {m}
                </option>
              ))}
              {!ollamaHealth.models.includes(selectedModel) && (
                <option value={selectedModel} className="bg-white dark:bg-slate-900 text-amber-800 dark:text-amber-300">
                  {selectedModel} (configured)
                </option>
              )}
            </select>
          ) : (
            <input
              type="text"
              value={selectedModel}
              onChange={e => {
                setSelectedModel(e.target.value);
                try {
                  localStorage.setItem(MODEL_STORAGE_KEY, e.target.value);
                } catch {}
              }}
              placeholder={PREFERRED_VEDIC_14B_MODEL}
              className="glass-control border-purple-500/40 rounded-lg px-2.5 py-1 text-xs font-mono font-bold text-amber-800 dark:text-amber-300 w-64 focus:outline-none"
            />
          )}

          <div className="glass-segmented inline-flex rounded-lg p-0.5">
            <button
              type="button"
              onClick={() => {
                setResponseLanguage('en');
                try {
                  localStorage.setItem('astro_qa_language', 'en');
                } catch {}
              }}
              className={`px-2 py-0.5 rounded text-[10.5px] font-bold cursor-pointer transition flex items-center gap-1 ${
                responseLanguage === 'en'
                  ? 'bg-cyan-600 dark:bg-cyan-500 text-white dark:text-slate-950 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Globe className="w-3 h-3" />
              <span>English</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setResponseLanguage('ta');
                try {
                  localStorage.setItem('astro_qa_language', 'ta');
                } catch {}
              }}
              className={`px-2 py-0.5 rounded text-[10.5px] font-bold cursor-pointer transition ${
                responseLanguage === 'ta'
                  ? 'bg-amber-600 dark:bg-amber-500 text-white dark:text-slate-950 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              தமிழ்
            </button>
          </div>

          <span className="glass-control px-2 py-0.5 rounded text-[10px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
            ctx: {numCtx.toLocaleString()}
          </span>
        </div>

        {/* Cached Prediction Switcher */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1">
            <Database className="w-3.5 h-3.5" />
            <span>Prediction Cache:</span>
          </span>
          <select
            value={selectedCacheId}
            onChange={e => onSelectCachedPrediction(e.target.value)}
            disabled={isLoadingCacheEntry}
            className="glass-control border-amber-500/40 rounded-lg px-2.5 py-1 text-xs text-slate-800 dark:text-slate-200 max-w-xs sm:max-w-sm truncate focus:outline-none cursor-pointer"
          >
            {activeNarrative && (
              <option value="__live__" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                Active Screen Report ({activeContext?.isMultiYearPrediction ? 'Multi-Year' : activeContext?.isComprehensiveMonthly ? 'Monthly' : 'House'})
              </option>
            )}
            {cachedEntries.map(entry => (
              <option key={entry.cacheId} value={entry.cacheId} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                [{entry.scope === 'multi_year' ? 'Yearly' : entry.scope === 'monthly' ? 'Month' : 'House'}] {entry.title} — {entry.modelUsed}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={onRefreshCacheList}
            className="glass-control px-2 py-1 rounded-lg text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white text-[11px] cursor-pointer"
            title="Refresh cached prediction JSON list from disk"
          >
            ↻
          </button>

          {cacheHtmlUrl && (
            <a
              href={cacheHtmlUrl}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-800 dark:text-cyan-300 border border-cyan-500/40 font-semibold text-[11px]"
              title="Open cached HTML report saved alongside JSON"
            >
              <FileCode className="w-3 h-3" />
              <span>Cached HTML</span>
              <ExternalLink className="w-2.5 h-2.5" />
            </a>
          )}
        </div>
      </div>

      {/* OPTIONAL SETTINGS DRAWER */}
      {showSettingsDrawer && (
        <div className="glass-subpanel border-x-0 border-t-0 px-4 py-3 grid grid-cols-1 sm:grid-cols-4 gap-3 text-[11px]">
          <div>
            <label className="block text-slate-600 dark:text-slate-300 font-bold mb-1">Ollama Endpoint URL</label>
            <input
              type="text"
              value={ollamaEndpoint}
              onChange={e => {
                setOllamaEndpoint(e.target.value);
                try {
                  localStorage.setItem(ENDPOINT_STORAGE_KEY, e.target.value);
                } catch {}
              }}
              className="w-full glass-control rounded-lg px-2.5 py-1.5 font-mono text-amber-800 dark:text-amber-200 focus:outline-none focus:border-purple-400"
              placeholder="http://localhost:11434"
            />
          </div>
          <div>
            <label className="block text-slate-600 dark:text-slate-300 font-bold mb-1">Custom Tag Override (e.g. qwen3:17b)</label>
            <input
              type="text"
              value={customModelOverride}
              onChange={e => setCustomModelOverride(e.target.value)}
              className="w-full glass-control rounded-lg px-2.5 py-1.5 font-mono text-slate-900 dark:text-white focus:outline-none focus:border-purple-400"
              placeholder={selectedModel}
            />
          </div>
          <div>
            <label className="block text-slate-600 dark:text-slate-300 font-bold mb-1">Context Window (num_ctx)</label>
            <select
              value={numCtx}
              onChange={e => {
                const v = parseInt(e.target.value, 10);
                setNumCtx(v);
                try {
                  localStorage.setItem(CTX_STORAGE_KEY, String(v));
                } catch {}
              }}
              className="w-full glass-control rounded-lg px-2.5 py-1.5 font-mono text-emerald-800 dark:text-emerald-300 focus:outline-none cursor-pointer"
            >
              <option value={8192} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">8,192 tokens (Faster)</option>
              <option value={16384} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">16,384 tokens (Recommended Q14B/Q17B)</option>
              <option value={32768} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">32,768 tokens (Deep Multi-Year)</option>
            </select>
          </div>
          <div>
            <label className="block text-slate-600 dark:text-slate-300 font-bold mb-1">Reasoning Temperature</label>
            <select
              value={temperature}
              onChange={e => setTemperature(parseFloat(e.target.value))}
              className="w-full glass-control rounded-lg px-2.5 py-1.5 font-mono text-cyan-800 dark:text-cyan-300 focus:outline-none cursor-pointer"
            >
              <option value={0.2} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">0.20 — Strict Astrological Precision</option>
              <option value={0.3} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">0.30 — Balanced Advisory (Default)</option>
              <option value={0.45} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">0.45 — Nuanced Reflective Synthesis</option>
            </select>
          </div>
        </div>
      )}

      {/* OPTIONAL CACHE INSPECTOR DRAWER */}
      {showCacheInspector && (() => {
        const fullCachedJsonText = exportCachedEntryJson(activeCacheEntry, {
          context: activeContext,
          narrative: activeNarrative
        });
        const handleDownloadCacheJson = () => {
          const blob = new Blob([fullCachedJsonText], { type: 'application/json;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `${activeCacheEntry?.cacheId || 'vedic_superset_report'}.json`;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          URL.revokeObjectURL(url);
        };

        return (
          <div className="glass-subpanel border-x-0 border-t-0 border-amber-500/30 px-4 py-3 space-y-2.5 text-[11px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-amber-800 dark:text-amber-300">
                  Cached Context Payload Fed to {effectiveModel}
                </span>
                <div className="glass-segmented flex items-center gap-1 rounded-lg p-0.5">
                  <button
                    type="button"
                    onClick={() => setCacheInspectorTab('pack')}
                    className={`px-2 py-0.5 rounded-md text-[10.5px] font-bold cursor-pointer transition ${
                      cacheInspectorTab === 'pack'
                        ? 'glass-btn-primary text-slate-950'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Prompt + Context Pack
                  </button>
                  <button
                    type="button"
                    onClick={() => setCacheInspectorTab('json')}
                    className={`px-2 py-0.5 rounded-md text-[10.5px] font-bold cursor-pointer transition ${
                      cacheInspectorTab === 'json'
                        ? 'glass-btn-primary text-slate-950'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Complete Cached JSON ({(fullCachedJsonText.length / 1024).toFixed(1)} KB)
                  </button>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopyMessage('cache_json_full', fullCachedJsonText)}
                  className="glass-control flex items-center gap-1 px-2 py-1 rounded text-emerald-800 dark:text-emerald-300 text-[10.5px] font-bold cursor-pointer"
                >
                  {copiedId === 'cache_json_full' ? <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedId === 'cache_json_full' ? 'Copied JSON' : 'Copy Full JSON'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadCacheJson}
                  className="glass-control flex items-center gap-1 px-2 py-1 rounded text-amber-800 dark:text-amber-300 text-[10.5px] font-bold cursor-pointer"
                >
                  <Download className="w-3 h-3" />
                  <span>Download JSON</span>
                </button>
                <span className="text-slate-600 dark:text-slate-400 font-mono">
                  {activeCacheEntry?.cacheId ? `ID: ${activeCacheEntry.cacheId}` : 'Live In-Memory Report'}
                </span>
              </div>
            </div>

            {cacheInspectorTab === 'pack' ? (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-600 dark:text-slate-400 block mb-1">
                    Original Prompt Sent to Cloud/Report Engine ({cachePromptPreview.length} chars)
                  </span>
                  <pre className="bg-slate-900/95 dark:bg-black/70 border border-slate-700/60 rounded-lg p-2.5 font-mono text-[10.5px] text-slate-100 dark:text-slate-300 max-h-48 overflow-y-auto whitespace-pre-wrap">
                    {cachePromptPreview || 'Prompt reference unavailable for heuristic fallback report.'}
                  </pre>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-600 dark:text-slate-400 block mb-1">
                    Compact Cached JSON + Transit Pack Preview
                  </span>
                  <pre className="bg-slate-900/95 dark:bg-black/70 border border-slate-700/60 rounded-lg p-2.5 font-mono text-[10.5px] text-emerald-200 max-h-48 overflow-y-auto whitespace-pre-wrap">
                    {buildCompactReportContextPack(activeContext, activeNarrative, questionInput || 'general overview', {
                      promptSent: cachePromptPreview,
                      cacheTitle: activeCacheEntry?.title
                    })}
                  </pre>
                </div>
              </div>
            ) : (
              <div>
                <span className="text-[10px] font-bold uppercase text-slate-600 dark:text-slate-400 block mb-1">
                  Complete Cached JSON (Browser Cache + Disk — promptSent + context + eventManufacturingSuperset + narrative)
                </span>
                <pre className="bg-slate-900/95 dark:bg-black/70 border border-slate-700/60 rounded-lg p-2.5 font-mono text-[10.5px] text-cyan-200 max-h-72 overflow-y-auto whitespace-pre-wrap">
                  {fullCachedJsonText}
                </pre>
              </div>
            )}
          </div>
        );
      })()}

      {/* BODY: DYNAMIC PREDICTION-DRIVEN CARDS + FREE-FORM QUESTION BOX + CHAT THREAD */}
      <div className="p-4 space-y-4">
        {!activeNarrative ? (
          <div className="glass-subpanel p-4 rounded-xl text-slate-700 dark:text-slate-300 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-amber-800 dark:text-amber-300">Select a Cached Prediction JSON Above or Generate a Report First</p>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                Once a Monthly or Yearly report is generated or loaded from the cache dropdown, contextual question cards tailored to that prediction will appear here automatically.
              </p>
            </div>
          </div>
        ) : (
          <>
            {/* PREDICTION-DRIVEN DYNAMIC SUGGESTION CARDS */}
            {dynamicCards.length > 0 && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-purple-800 dark:text-purple-300 flex items-center gap-1.5">
                    <Compass className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    <span>Relevant Follow-Up Questions From This Prediction (Click to Pre-Fill &amp; Personalize)</span>
                  </span>
                  <span className="text-[10px] text-slate-600 dark:text-slate-400">
                    Clicking fills the box below so you can add your real backstory before sending
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                  {dynamicCards.map(card => (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => handleSelectSuggestionCard(card)}
                      className="glass-subpanel text-left p-2.5 rounded-xl hover:border-purple-500/60 dark:hover:border-purple-400/60 transition group cursor-pointer space-y-1"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-bold text-amber-800 dark:text-amber-300 truncate">
                          {card.badge}
                        </span>
                        <Sparkles className="w-3 h-3 text-purple-600 dark:text-purple-400 opacity-60 group-hover:opacity-100 shrink-0" />
                      </div>
                      <div className="text-[11.5px] font-bold text-slate-900 dark:text-white leading-snug group-hover:text-purple-800 dark:group-hover:text-purple-200">
                        {card.title}
                      </div>
                      <p className="text-[10px] text-slate-600 dark:text-slate-300 leading-snug line-clamp-2">
                        {card.reasoningTag}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* CONVERSATION THREAD */}
            {messages.length > 0 && (
              <div className="glass-subpanel space-y-3 max-h-[460px] overflow-y-auto pr-1 rounded-xl p-3">
                {messages.map(msg => (
                  <div
                    key={msg.id}
                    className={`rounded-xl p-3 border ${
                      msg.role === 'user'
                        ? 'bg-purple-500/15 dark:bg-purple-950/35 border-purple-500/40 ml-4 sm:ml-10'
                        : msg.isOfflineFallback
                        ? 'bg-amber-500/15 dark:bg-amber-950/25 border-amber-500/40 mr-2 sm:mr-6'
                        : 'glass-panel mr-2 sm:mr-6'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                      <div className="flex items-center gap-1.5 text-[10.5px] font-bold">
                        {msg.role === 'user' ? (
                          <span className="text-purple-800 dark:text-purple-300 flex items-center gap-1">
                            <MessageSquare className="w-3 h-3" />
                            <span>Your Specific Question</span>
                          </span>
                        ) : (
                          <span className="text-emerald-800 dark:text-emerald-300 flex items-center gap-1">
                            <Bot className="w-3.5 h-3.5" />
                            <span>{msg.modelUsed || effectiveModel}</span>
                          </span>
                        )}
                        <span className="text-slate-600 dark:text-slate-400 font-mono font-normal tabular-nums">{msg.timestamp}</span>
                        {msg.durationMs !== undefined && (
                          <span className="text-slate-600 dark:text-slate-400 font-mono font-normal tabular-nums">
                            • {(msg.durationMs / 1000).toFixed(1)}s
                          </span>
                        )}
                        {msg.evalCount !== undefined && (
                          <span className="text-slate-600 dark:text-slate-400 font-mono font-normal tabular-nums">
                            • {msg.evalCount} tok
                          </span>
                        )}
                      </div>

                      {msg.role === 'assistant' && (
                        <button
                          type="button"
                          onClick={() => handleCopyMessage(msg.id, msg.text)}
                          className="glass-control flex items-center gap-1 text-[10px] text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white px-2 py-0.5 rounded cursor-pointer"
                        >
                          {copiedId === msg.id ? <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3 h-3" />}
                          <span>{copiedId === msg.id ? 'Copied' : 'Copy'}</span>
                        </button>
                      )}
                    </div>

                    {msg.role === 'user' ? (
                      <p className="text-xs sm:text-[13px] text-slate-900 dark:text-white whitespace-pre-wrap leading-relaxed">
                        {msg.text}
                      </p>
                    ) : (
                      <RichFormattedText text={msg.text} />
                    )}
                  </div>
                ))}

                {isAsking && (
                  <div className="glass-panel rounded-xl p-3 border-purple-500/40 flex flex-wrap items-center justify-between gap-2.5 text-purple-800 dark:text-purple-200 mr-6">
                    <div className="flex items-center gap-2.5">
                      <RefreshCw className="w-4 h-4 text-purple-600 dark:text-purple-400 animate-spin" />
                      <span className="text-xs font-mono">
                        Consulting local model <strong>{effectiveModel}</strong> against cached prediction JSON &amp; ephemeris windows...
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleCancelAsking}
                      className="px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/50 text-rose-800 dark:text-rose-200 font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                      <span>Cancel Request</span>
                    </button>
                  </div>
                )}
                <div ref={threadEndRef} />
              </div>
            )}

            {/* FREE-FORM QUESTION COMPOSER */}
            <form onSubmit={handleAskPrivateLLM} className="space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <label className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>Ask Your Specific Personal Question Privately (stays 100% on your machine):</span>
                </label>
                {messages.length > 0 && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleDownloadTranscript}
                      className="glass-control flex items-center gap-1 px-2 py-0.5 rounded text-slate-700 dark:text-slate-200 text-[10.5px] cursor-pointer"
                    >
                      <Download className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                      <span>Save Q&amp;A (.md)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setMessages([])}
                      className="glass-control flex items-center gap-1 px-2 py-0.5 rounded text-rose-700 dark:text-rose-300 text-[10.5px] cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Clear</span>
                    </button>
                  </div>
                )}
              </div>

              <textarea
                ref={textareaRef}
                rows={3}
                value={questionInput}
                onChange={e => setQuestionInput(e.target.value)}
                onKeyDown={e => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    e.preventDefault();
                    handleAskPrivateLLM();
                  }
                }}
                placeholder="Type anything specific — e.g., During [past period] I met someone and [what happened] — based on Venus Direct, Neecha Bhanga, and the relationship predictions above, will things clear up here or should I move on?"
                className="w-full glass-control rounded-xl border-purple-500/40 focus:border-amber-500 p-3 text-xs sm:text-[13px] text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none resize-y leading-relaxed"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[10.5px] text-slate-600 dark:text-slate-400">
                  Engine: <strong className="text-amber-800 dark:text-amber-300 font-mono">{effectiveModel}</strong> &bull; Endpoint: <code className="text-slate-800 dark:text-slate-200">{ollamaEndpoint}</code> &bull; Press <kbd className="glass-control px-1 py-0.5 rounded text-[10px]">Ctrl+Enter</kbd> to send
                </span>
                <div className="flex items-center gap-2">
                  {isAsking && (
                    <button
                      type="button"
                      onClick={handleCancelAsking}
                      className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/50 text-rose-800 dark:text-rose-200 font-bold text-xs cursor-pointer transition"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Cancel Request</span>
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={!questionInput.trim() || isAsking}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-bold text-xs shadow-lg disabled:opacity-40 cursor-pointer transition active:scale-95"
                  >
                    {isAsking ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                    <span>{isAsking ? 'Thinking Locally...' : 'Ask Private LLM'}</span>
                  </button>
                </div>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
};
