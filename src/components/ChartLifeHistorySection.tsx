import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  Download,
  Heart,
  Briefcase,
  Activity,
  Users,
  Wallet,
  Sparkles,
  ScrollText,
  KeyRound,
  Loader2,
  XCircle,
  AlertCircle,
  CheckCircle2,
  Clock,
  Copy,
  Check,
  Eye,
  EyeOff,
  HardDrive
} from 'lucide-react';
import { NatalPlacement, PersonMaster } from '../data/horoscopeData';
import { DashaIntervalItem } from '../data/apiService';
import { NatalAspectId, NatalV1EnrichmentInput } from '../services/natalDashaPromiseEngine';
import {
  buildCompleteLifeHistoryContext,
  fetchPersonFullLifelineBundle,
  formatLifeHistoryPromptForCopy,
  LifeHistoryComputedContext,
  LifeHistoryProviderId,
  runSingleProviderLifeHistory,
  StoredLifeHistoryReport
} from '../services/lifeHistoryService';
import { downloadLifeHistoryPdf } from '../services/lifeHistoryPdfExport';

interface ChartLifeHistorySectionProps {
  personId: string;
  profile: Partial<PersonMaster> & { person_id: string; person_name?: string };
  symbolicLabel?: string;
  placements: NatalPlacement[];
  enrichment?: NatalV1EnrichmentInput;
  expanded: boolean;
  onToggleExpand: () => void;
  reports: Partial<Record<LifeHistoryProviderId, StoredLifeHistoryReport>>;
  isLoadingSavedReports?: boolean;
  onReportGenerated: (providerId: LifeHistoryProviderId, result: StoredLifeHistoryReport) => void;
  onContextReady?: (ctx: LifeHistoryComputedContext) => void;
}

function renderGlassMarkdown(md: string): React.ReactNode {
  const lines = md.split('\n');
  const elements: React.ReactNode[] = [];
  let i = 0;

  const renderInline = (text: string): React.ReactNode[] => {
    const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    return parts.map((part, idx) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return (
          <strong key={idx} className="text-slate-900 dark:text-white font-semibold">
            {part.slice(2, -2)}
          </strong>
        );
      }
      if (part.startsWith('`') && part.endsWith('`')) {
        return (
          <code
            key={idx}
            className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-white/10 text-amber-800 dark:text-amber-300 text-xs font-mono"
          >
            {part.slice(1, -1)}
          </code>
        );
      }
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    });
  };

  while (i < lines.length) {
    const trimmed = lines[i].trim();
    if (!trimmed) {
      i++;
      continue;
    }

    if (trimmed.startsWith('|') && i + 1 < lines.length && lines[i + 1].trim().startsWith('|')) {
      const tableLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        tableLines.push(lines[i].trim());
        i++;
      }
      const rows = tableLines
        .filter(r => !/^\|[\s:|-]+\|$/.test(r))
        .map(r => r.replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim()));
      const header = rows[0] || [];
      const body = rows.slice(1);
      elements.push(
        <div key={`tbl-${i}`} className="glass-table-wrap overflow-x-auto my-3 rounded-xl">
          <table className="w-full text-xs text-left border-collapse">
            <thead className="glass-thead text-amber-800 dark:text-amber-300">
              <tr>
                {header.map((h, cIdx) => (
                  <th key={cIdx} className="px-3.5 py-2.5 font-bold whitespace-nowrap">
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="glass-tbody">
              {body.map((row, rIdx) => (
                <tr key={rIdx}>
                  {row.map((cell, cIdx) => (
                    <td key={cIdx} className="px-3.5 py-2.5 text-slate-700 dark:text-slate-200 align-top">
                      {renderInline(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    if (trimmed.startsWith('### ')) {
      elements.push(
        <h4
          key={`h3-${i}`}
          className="text-sm sm:text-base font-bold text-amber-800 dark:text-amber-300 mt-5 mb-2 border-b border-slate-300/60 dark:border-white/10 pb-1"
        >
          {renderInline(trimmed.slice(4))}
        </h4>
      );
      i++;
      continue;
    }
    if (trimmed.startsWith('## ')) {
      elements.push(
        <h3 key={`h2-${i}`} className="text-base font-bold text-slate-900 dark:text-white mt-5 mb-2">
          {renderInline(trimmed.slice(3))}
        </h3>
      );
      i++;
      continue;
    }
    if (trimmed.startsWith('# ')) {
      elements.push(
        <h2 key={`h1-${i}`} className="text-lg font-extrabold text-amber-800 dark:text-amber-300 mt-4 mb-2">
          {renderInline(trimmed.slice(2))}
        </h2>
      );
      i++;
      continue;
    }
    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ''));
        i++;
      }
      elements.push(
        <ul key={`ul-${i}`} className="list-disc pl-5 space-y-1.5 my-2 text-xs sm:text-sm text-slate-700 dark:text-slate-200">
          {items.map((it, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInline(it)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    elements.push(
      <p key={`p-${i}`} className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed my-2">
        {renderInline(trimmed)}
      </p>
    );
    i++;
  }

  return <div className="space-y-1">{elements}</div>;
}

function getLifeStageTag(idx: number, total: number): string {
  if (idx <= 2) return 'Early Life';
  if (idx <= Math.max(5, Math.floor(total * 0.65))) return 'Middle Life';
  return 'Later Life';
}

export const ChartLifeHistorySection: React.FC<ChartLifeHistorySectionProps> = ({
  personId,
  profile,
  symbolicLabel,
  placements,
  enrichment,
  expanded,
  onToggleExpand,
  reports,
  isLoadingSavedReports = false,
  onReportGenerated,
  onContextReady
}) => {
  const [loadedIntervals, setLoadedIntervals] = useState<DashaIntervalItem[] | undefined>(undefined);
  const [loadedEnrichment, setLoadedEnrichment] = useState<NatalV1EnrichmentInput | undefined>(enrichment);
  const [customFocusNote, setCustomFocusNote] = useState<string>('');
  const [activeProviderTab, setActiveProviderTab] = useState<LifeHistoryProviderId>(() =>
    reports.claude_fable?.success && !reports.gemini_pro?.success ? 'claude_fable' : 'gemini_pro'
  );
  const userPickedTabRef = useRef(false);
  const [runningProvider, setRunningProvider] = useState<LifeHistoryProviderId | null>(null);
  const [showApiKeys, setShowApiKeys] = useState<boolean>(false);
  const [showPromptDrawer, setShowPromptDrawer] = useState<boolean>(false);
  const [copiedPromptTarget, setCopiedPromptTarget] = useState<'main' | 'report' | null>(null);
  const [geminiKeyDraft, setGeminiKeyDraft] = useState<string>(() => {
    try {
      return localStorage.getItem('astro_gemini_api_key') || '';
    } catch {
      return '';
    }
  });
  const [anthropicKeyDraft, setAnthropicKeyDraft] = useState<string>(() => {
    try {
      return localStorage.getItem('astro_anthropic_api_key') || '';
    } catch {
      return '';
    }
  });

  const abortRef = useRef<AbortController | null>(null);

  // Sync authoritative lifeline intervals from local/REST data (no LLM call!)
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
      abortRef.current?.abort();
    };
  }, [personId]);

  const computedContext = useMemo(() => {
    return buildCompleteLifeHistoryContext({
      personId,
      profile,
      placements,
      apiIntervals: loadedIntervals,
      enrichment: loadedEnrichment || enrichment,
      customFocusNote
    });
  }, [personId, profile, placements, loadedIntervals, loadedEnrichment, enrichment, customFocusNote]);

  useEffect(() => {
    onContextReady?.(computedContext);
  }, [computedContext]);

  useEffect(() => {
    if (!userPickedTabRef.current && !reports.gemini_pro?.success && reports.claude_fable?.success) {
      setActiveProviderTab('claude_fable');
    }
  }, [reports.gemini_pro?.success, reports.claude_fable?.success]);

  const geminiReport = reports.gemini_pro;
  const fableReport = reports.claude_fable;
  const isGeminiLocked = Boolean(geminiReport?.success);
  const isFableLocked = Boolean(fableReport?.success);

  const handleRunProvider = async (providerId: LifeHistoryProviderId) => {
    // Enforce strictly separate, non-simultaneous, one-time-per-profile execution
    if (runningProvider !== null || isLoadingSavedReports) return;
    if (providerId === 'gemini_pro' && isGeminiLocked) return;
    if (providerId === 'claude_fable' && isFableLocked) return;

    setActiveProviderTab(providerId);
    setRunningProvider(providerId);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      // Ensure full REST intervals are loaded if not already
      let ctxToRun = computedContext;
      if (!loadedIntervals) {
        const bundle = await fetchPersonFullLifelineBundle(personId, profile, placements);
        if (bundle.apiIntervals?.length || bundle.enrichment) {
          if (bundle.apiIntervals?.length) setLoadedIntervals(bundle.apiIntervals);
          if (bundle.enrichment) setLoadedEnrichment(bundle.enrichment);
          ctxToRun = buildCompleteLifeHistoryContext({
            personId,
            profile: bundle.profile,
            placements: bundle.placements,
            apiIntervals: bundle.apiIntervals,
            enrichment: bundle.enrichment || loadedEnrichment || enrichment,
            customFocusNote
          });
        }
      }

      const result = await runSingleProviderLifeHistory({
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

  const handleCancelRun = () => {
    abortRef.current?.abort();
  };

  const handleCopyPrompt = async (
    target: 'main' | 'report',
    customSystem?: string,
    customPrompt?: string
  ) => {
    const sys = customSystem ?? computedContext.promptResult.systemInstruction;
    const pr = customPrompt ?? computedContext.promptResult.prompt;
    const fullText = formatLifeHistoryPromptForCopy(sys, pr);
    try {
      await navigator.clipboard.writeText(fullText);
      setCopiedPromptTarget(target);
      setTimeout(() => setCopiedPromptTarget(prev => (prev === target ? null : prev)), 2500);
    } catch {
      // Fallback textarea copy
      const ta = document.createElement('textarea');
      ta.value = fullText;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        setCopiedPromptTarget(target);
        setTimeout(() => setCopiedPromptTarget(prev => (prev === target ? null : prev)), 2500);
      } catch {}
      document.body.removeChild(ta);
    }
  };

  const handleDownloadProviderPdf = (providerScope: LifeHistoryProviderId | 'both') => {
    downloadLifeHistoryPdf({
      profile: computedContext.profile,
      symbolicLabel,
      placements: computedContext.placements,
      dashaTree: computedContext.dashaTree,
      evaluation: computedContext.evaluation,
      lifetimeEval: computedContext.lifetimeEval,
      providerScope,
      reports
    });
  };

  const activeReport = reports[activeProviderTab];
  const hasBothSuccess = Boolean(geminiReport?.success && fableReport?.success);
  const effectiveSystemPrompt =
    activeReport?.success && activeReport.systemInstructionUsed
      ? activeReport.systemInstructionUsed
      : computedContext.promptResult.systemInstruction;
  const effectiveUserPrompt =
    activeReport?.success && activeReport.promptUsed
      ? activeReport.promptUsed
      : computedContext.promptResult.prompt;
  const effectivePromptFullText = formatLifeHistoryPromptForCopy(effectiveSystemPrompt, effectiveUserPrompt);
  const effectivePromptChars = effectiveUserPrompt.length;
  const effectivePromptTokens = Math.round(effectivePromptChars / 4);

  const pillars: Array<{ id: NatalAspectId; title: string; icon: React.ComponentType<{ className?: string }>; color: string }> = [
    { id: 'family', title: 'Family Life', icon: Users, color: 'text-purple-700 dark:text-purple-300' },
    { id: 'career', title: 'Career', icon: Briefcase, color: 'text-cyan-700 dark:text-cyan-300' },
    { id: 'health', title: 'Health', icon: Activity, color: 'text-emerald-700 dark:text-emerald-300' },
    { id: 'love', title: 'Love & Romance', icon: Heart, color: 'text-rose-700 dark:text-rose-300' },
    { id: 'finance', title: 'Income & Finance', icon: Wallet, color: 'text-amber-700 dark:text-amber-300' }
  ];

  return (
    <div className="glass-panel rounded-2xl overflow-hidden transition-all">
      {/* Header */}
      <div
        onClick={onToggleExpand}
        className="glass-header-slab p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-2 cursor-pointer select-none"
      >
        <div className="flex items-center gap-2">
          <BookOpen className="w-4 h-4 text-amber-700 dark:text-amber-300" />
          <h4 className="text-sm font-bold text-slate-900 dark:text-white">
            5. Complete Life History &amp; Life Overview PDF (Gemini &amp; Fable)
          </h4>
        </div>
        <div className="flex items-center gap-2.5">
          {geminiReport?.success && (
            <span className="text-[11px] font-bold text-amber-800 dark:text-amber-300">
              Gemini Ready
            </span>
          )}
          {fableReport?.success && (
            <span className="text-[11px] font-bold text-purple-800 dark:text-purple-300">
              Fable Ready
            </span>
          )}
          <button
            type="button"
            className="glass-control p-1.5 rounded-lg text-slate-700 dark:text-slate-300 transition cursor-pointer"
            title={expanded ? 'Minimize Life History' : 'Expand Life History'}
          >
            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="p-4 sm:p-5 space-y-5">
          {/* 5-Pillar Natal Summary + Life Lifeline Preview */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 glass-subpanel rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-300/60 dark:border-white/10 pb-2">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  5 Core Life History Pillars (Chart Baseline)
                </span>
                <span className="text-[11px] font-mono text-slate-600 dark:text-slate-400">
                  D1 + D9 + Vargas + SAV + Shadbala
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {pillars.map(p => {
                  const Icon = p.icon;
                  const base = computedContext.evaluation.baselineAspects[p.id];
                  return (
                    <div
                      key={p.id}
                      className="glass-control rounded-xl p-2.5 flex items-start justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                          <Icon className={`w-3.5 h-3.5 shrink-0 ${p.color}`} />
                          <span>{p.title}</span>
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 truncate" title={base.verdict}>
                          {base.verdict}
                        </div>
                      </div>
                      <span className="text-xs font-mono font-bold text-amber-800 dark:text-amber-300 tabular-nums shrink-0">
                        {base.score}%
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-5 glass-subpanel rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-300/60 dark:border-white/10 pb-2">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  Life Lifeline (Vimshottari Spine)
                </span>
                <span className="text-[11px] font-mono text-amber-700 dark:text-amber-300 tabular-nums">
                  {computedContext.dashaTree.length} Mahadashas
                </span>
              </div>
              <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
                {computedContext.dashaTree.map((md, idx) => {
                  const refIso = computedContext.lifetimeEval.referenceDateIso;
                  const isActive = md.startDate <= refIso && md.endDate >= refIso;
                  const isPast = md.endDate < refIso;
                  return (
                    <div
                      key={md.index}
                      className={`px-2.5 py-1.5 rounded-lg border text-[11px] flex items-center justify-between gap-2 ${
                        isActive
                          ? 'bg-amber-500/15 border-amber-500/50 text-amber-900 dark:text-amber-200'
                          : isPast
                          ? 'bg-black/5 dark:bg-white/5 border-slate-300/40 dark:border-white/10 text-slate-500 dark:text-slate-400'
                          : 'glass-control text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono font-bold text-amber-700 dark:text-amber-400 shrink-0 tabular-nums">MD{md.index}</span>
                        <span className="font-semibold truncate">{md.cleanMdLord}</span>
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 shrink-0">
                          · {getLifeStageTag(idx, computedContext.dashaTree.length)}
                        </span>
                      </div>
                      <span className="font-mono text-[10px] shrink-0 tabular-nums">
                        {md.startDate.slice(0, 4)}–{md.endDate.slice(0, 4)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Separate Manual Trigger Bar (Never Automatic, Never Simultaneous) */}
          <div className="glass-subpanel rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h5 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-700 dark:text-amber-300" />
                  <span>Generate Complete Life History (Run Separately on User Trigger)</span>
                </h5>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                  Sends full D1 &amp; D9 charts, 11-body placements, Vargas, SAV/BAV, Shadbala, Yogas &amp; Vimshottari life lifeline to the selected LLM to write Family, Career, Health, Love/Marriage &amp; Income/Revenue Streams.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopyPrompt('main', effectiveSystemPrompt, effectiveUserPrompt)}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer transition whitespace-nowrap shrink-0 ${
                    copiedPromptTarget === 'main'
                      ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-800 dark:text-emerald-300'
                      : 'glass-control text-slate-800 dark:text-slate-200 hover:brightness-105'
                  }`}
                  title="Copy the full system instruction & natal prompt used for Life History generation"
                >
                  {copiedPromptTarget === 'main' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                  )}
                  <span>{copiedPromptTarget === 'main' ? 'Prompt Copied!' : 'Copy Prompt'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowPromptDrawer(!showPromptDrawer)}
                  className="glass-control flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs text-slate-800 dark:text-slate-200 cursor-pointer transition whitespace-nowrap shrink-0"
                  title="Inspect the exact prompt sent to Gemini / Fable"
                >
                  {showPromptDrawer ? (
                    <EyeOff className="w-3.5 h-3.5 text-cyan-700 dark:text-cyan-400" />
                  ) : (
                    <Eye className="w-3.5 h-3.5 text-cyan-700 dark:text-cyan-400" />
                  )}
                  <span>{showPromptDrawer ? 'Hide Prompt' : 'View Prompt'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowApiKeys(!showApiKeys)}
                  className="glass-control flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs text-slate-800 dark:text-slate-200 cursor-pointer transition whitespace-nowrap shrink-0"
                >
                  <KeyRound className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                  <span>API Keys</span>
                </button>
              </div>
            </div>

            {showPromptDrawer && (
              <div className="glass-control p-3 rounded-xl space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-300/60 dark:border-white/10 pb-2">
                  <div className="flex items-center gap-2 text-[11px] text-cyan-800 dark:text-cyan-300 font-semibold">
                    <span>
                      {activeReport?.success && activeReport.promptUsed
                        ? `Saved Generation Prompt (${activeProviderTab === 'gemini_pro' ? 'Gemini' : 'Fable'})`
                        : 'Full Generation Prompt (System Instruction + Natal Lifeline Prompt)'}
                    </span>
                    <span className="font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                      ({effectivePromptChars.toLocaleString()} chars &bull; ~
                      {effectivePromptTokens.toLocaleString()} tokens)
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyPrompt('main', effectiveSystemPrompt, effectiveUserPrompt)}
                    className="glass-control flex items-center gap-1 px-2.5 py-1 rounded-lg text-slate-800 dark:text-slate-200 text-[11px] font-semibold cursor-pointer"
                  >
                    {copiedPromptTarget === 'main' ? (
                      <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Copy className="w-3 h-3 text-amber-700 dark:text-amber-400" />
                    )}
                    <span>{copiedPromptTarget === 'main' ? 'Copied' : 'Copy Full Prompt'}</span>
                  </button>
                </div>
                <pre className="max-h-72 overflow-y-auto whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-slate-800 dark:text-slate-200 bg-white/60 dark:bg-slate-950/60 p-3 rounded-lg border border-slate-300/60 dark:border-white/10">
                  {effectivePromptFullText}
                </pre>
              </div>
            )}

            {showApiKeys && (
              <div className="glass-control grid grid-cols-1 md:grid-cols-2 gap-3 p-3 rounded-xl text-xs">
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-amber-800 dark:text-amber-300 block">
                    Google Gemini API Key (Optional if set in .env)
                  </label>
                  <input
                    type="password"
                    value={geminiKeyDraft}
                    onChange={e => {
                      const v = e.target.value;
                      setGeminiKeyDraft(v);
                      try {
                        localStorage.setItem('astro_gemini_api_key', v);
                      } catch {}
                    }}
                    placeholder="AIza..."
                    className="glass-control w-full rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-400"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-purple-800 dark:text-purple-300 block">
                    Anthropic Claude / Fable API Key (Optional if set in .env)
                  </label>
                  <input
                    type="password"
                    value={anthropicKeyDraft}
                    onChange={e => {
                      const v = e.target.value;
                      setAnthropicKeyDraft(v);
                      try {
                        localStorage.setItem('astro_anthropic_api_key', v);
                      } catch {}
                    }}
                    placeholder="sk-ant-..."
                    className="glass-control w-full rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-purple-400"
                  />
                </div>
              </div>
            )}

            {/* Optional focus note */}
            <div>
              <input
                type="text"
                value={customFocusNote}
                onChange={e => setCustomFocusNote(e.target.value)}
                placeholder="Optional extra focus note (e.g., Emphasize middle-life business revenue streams or marriage timing)..."
                className="glass-control w-full rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500/60"
              />
            </div>

            {/* Trigger Buttons Row */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={runningProvider !== null || isLoadingSavedReports || isGeminiLocked}
                  onClick={() => handleRunProvider('gemini_pro')}
                  title={
                    isGeminiLocked
                      ? `Already generated and saved for ${personId} (one-time per profile)`
                      : 'Run Gemini Life History generation once for this profile'
                  }
                  className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition shadow whitespace-nowrap shrink-0 ${
                    isGeminiLocked
                      ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-500/40 cursor-not-allowed'
                      : runningProvider !== null || isLoadingSavedReports
                      ? 'glass-control text-slate-400 cursor-not-allowed'
                      : 'glass-btn-primary text-slate-950 cursor-pointer'
                  }`}
                >
                  {runningProvider === 'gemini_pro' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : isGeminiLocked ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  <span>
                    {runningProvider === 'gemini_pro'
                      ? 'Generating with Gemini...'
                      : isGeminiLocked
                      ? 'Gemini Generated (Saved to Profile)'
                      : 'Generate Life History — Gemini'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={runningProvider !== null || isLoadingSavedReports || isFableLocked}
                  onClick={() => handleRunProvider('claude_fable')}
                  title={
                    isFableLocked
                      ? `Already generated and saved for ${personId} (one-time per profile)`
                      : 'Run Fable Life History generation once for this profile'
                  }
                  className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition shadow whitespace-nowrap shrink-0 ${
                    isFableLocked
                      ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-500/40 cursor-not-allowed'
                      : runningProvider !== null || isLoadingSavedReports
                      ? 'glass-control text-slate-400 cursor-not-allowed'
                      : 'bg-purple-600 hover:bg-purple-500 text-white cursor-pointer border-t border-purple-300/40'
                  }`}
                >
                  {runningProvider === 'claude_fable' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : isFableLocked ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <ScrollText className="w-4 h-4" />
                  )}
                  <span>
                    {runningProvider === 'claude_fable'
                      ? 'Generating with Fable...'
                      : isFableLocked
                      ? 'Fable Generated (Saved to Profile)'
                      : 'Generate Life History — Fable'}
                  </span>
                </button>

                {runningProvider !== null && (
                  <button
                    type="button"
                    onClick={handleCancelRun}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-800 dark:text-rose-200 border border-rose-500/40 text-xs font-semibold cursor-pointer transition"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Cancel</span>
                  </button>
                )}
              </div>

              {/* Overview PDF actions */}
              <div className="flex flex-wrap items-center gap-2">
                {hasBothSuccess && (
                  <button
                    type="button"
                    onClick={() => handleDownloadProviderPdf('both')}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer transition shadow"
                    title="Download Combined Overview PDF (Overview + Charts + Placements + Gemini & Fable)"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Combined PDF</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Provider Output Tabs (Separate Views for Gemini & Fable) */}
          <div className="glass-subpanel rounded-2xl overflow-hidden">
            <div className="glass-header-slab px-4 py-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    userPickedTabRef.current = true;
                    setActiveProviderTab('gemini_pro');
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                    activeProviderTab === 'gemini_pro'
                      ? 'glass-nav-active text-white dark:text-amber-100'
                      : 'glass-control text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  <span>Gemini Life History</span>
                  {geminiReport?.success && <CheckCircle2 className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    userPickedTabRef.current = true;
                    setActiveProviderTab('claude_fable');
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                    activeProviderTab === 'claude_fable'
                      ? 'bg-purple-600 text-white shadow'
                      : 'glass-control text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  <span>Fable Life History</span>
                  {fableReport?.success && <CheckCircle2 className="w-3.5 h-3.5" />}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleDownloadProviderPdf(activeProviderTab)}
                  className="glass-btn-primary flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-slate-950 text-xs font-bold cursor-pointer transition whitespace-nowrap shrink-0"
                  title="Download Complete Life History & Overview PDF"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>
                    Download {activeProviderTab === 'gemini_pro' ? 'Gemini' : 'Fable'} Overview PDF
                  </span>
                </button>
              </div>
            </div>

            <div className="p-4 sm:p-5">
              {runningProvider === activeProviderTab ? (
                <div className="py-10 flex flex-col items-center justify-center text-center space-y-3">
                  <Loader2 className="w-7 h-7 text-amber-600 dark:text-amber-400 animate-spin" />
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    Generating Complete Life History via{' '}
                    {activeProviderTab === 'gemini_pro' ? 'Google Gemini Pro' : 'Claude Fable 5.1'}...
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 max-w-lg">
                    Analyzing D1, D9, Divisional Vargas, SAV/BAV, Shadbala, Yogas, and the full Vimshottari Mahadasha spine across early, middle, and later life.
                  </p>
                </div>
              ) : activeReport ? (
                activeReport.success ? (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-300/60 dark:border-white/10 text-[11px] text-slate-600 dark:text-slate-400">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <span className="font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Completed</span>
                        </span>
                        <span
                          className="inline-flex items-center gap-1 text-emerald-800 dark:text-emerald-300 font-medium"
                          title={`Stored with profile ${personId} in data/life_histories/${personId.toUpperCase()}.json`}
                        >
                          <HardDrive className="w-3 h-3" />
                          <span>
                            Saved to profile
                            {activeReport.savedAt
                              ? ` (${new Date(activeReport.savedAt).toLocaleString('en-US', {
                                  month: 'short',
                                  day: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit'
                                })})`
                              : ''}
                          </span>
                        </span>
                        <span className="font-mono text-slate-700 dark:text-slate-300">Model: {activeReport.modelUsed}</span>
                        <span className="flex items-center gap-1 tabular-nums">
                          <Clock className="w-3 h-3" />
                          {(activeReport.executionTimeMs / 1000).toFixed(1)}s
                        </span>
                      </div>
                      <div className="flex items-center gap-2 flex-wrap">
                        {activeReport.tokenTelemetry && (
                          <span className="font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                            {activeReport.tokenTelemetry.inputTokens.toLocaleString()} in /{' '}
                            {activeReport.tokenTelemetry.outputTokens.toLocaleString()} out tokens
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            handleCopyPrompt(
                              'report',
                              activeReport.systemInstructionUsed,
                              activeReport.promptUsed
                            )
                          }
                          className={`flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition ${
                            copiedPromptTarget === 'report'
                              ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-800 dark:text-emerald-300'
                              : 'glass-control text-slate-800 dark:text-slate-200'
                          }`}
                          title="Copy the exact prompt used for this saved generation"
                        >
                          {copiedPromptTarget === 'report' ? (
                            <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <Copy className="w-3 h-3 text-amber-700 dark:text-amber-400" />
                          )}
                          <span>{copiedPromptTarget === 'report' ? 'Prompt Copied!' : 'Copy Prompt Used'}</span>
                        </button>
                      </div>
                    </div>
                    <div className="max-h-[680px] overflow-y-auto pr-2">
                      {renderGlassMarkdown(activeReport.answerMarkdown)}
                    </div>
                  </div>
                ) : (
                  <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-800 dark:text-rose-200 text-xs flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <div className="font-bold">
                        {activeProviderTab === 'gemini_pro' ? 'Gemini' : 'Fable'} Synthesis Failed
                      </div>
                      <div className="text-rose-700 dark:text-rose-300/90">{activeReport.error || 'Unknown error occurred.'}</div>
                    </div>
                  </div>
                )
              ) : (
                <div className="py-8 text-center space-y-2 text-slate-600 dark:text-slate-400">
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    No {activeProviderTab === 'gemini_pro' ? 'Gemini' : 'Fable'} Life History generated yet for{' '}
                    <span className="text-amber-700 dark:text-amber-300 font-mono">{personId}</span>.
                  </div>
                  <p className="text-[11px] max-w-xl mx-auto">
                    Click{' '}
                    <strong className="text-slate-900 dark:text-slate-100">
                      {activeProviderTab === 'gemini_pro'
                        ? 'Generate Life History — Gemini'
                        : 'Generate Life History — Fable'}
                    </strong>{' '}
                    above to send the complete chart, placements, and lifeline to that engine. You can also click{' '}
                    <strong className="text-slate-900 dark:text-slate-100">Download Overview PDF</strong> anytime to export the Overview, Charts, Placements &amp; Life Lifeline.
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
