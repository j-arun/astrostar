import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowDown,
  BookOpen,
  Briefcase,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Coins,
  Copy,
  Download,
  // === [ADDON: NATAL_V1_START] ===
  Edit3,
  // === [ADDON: NATAL_V1_END] ===
  Eye,
  FileDown,
  Heart,
  Home,
  Layers,
  Loader2,
  MessageSquare,
  Orbit,
  Play,
  Scale,
  Send,
  ShieldAlert,
  Sparkles,
  Square,
  // === [ADDON: NATAL_V1_START] ===
  Tag,
  Trash2,
  User,
  X
  // === [ADDON: NATAL_V1_END] ===
} from 'lucide-react';
import {
  DashaEvaluationRecord,
  DashaIntervalItem,
  deletePersonProfile,
  fetchDashaEvaluations,
  // === [ADDON: NATAL_V1_START] ===
  ingestedPersonsRegistry
  // === [ADDON: NATAL_V1_END] ===
} from '../data/apiService';
import storedPersonsData from '../data/stored_persons.json';
import { LLM_PROVIDERS, LLMProviderId } from '../services/llm/types';
import {
  AspectPeriodEval,
  LifetimeCategoryId,
  NATAL_ASPECT_ORDER,
  NATAL_ASPECT_SPECS,
  NatalAspectId,
  NatalPersonProfileInput,
  NatalPlacementRow,
  // === [ADDON: NATAL_V1_START] ===
  NatalV1EnrichmentInput,
  // === [ADDON: NATAL_V1_END] ===
  cleanNatalPlanetName,
  evaluateLifetimeNatalWindows,
  evaluateNatalDashaPromise
} from '../services/natalDashaPromiseEngine';
import {
  NatalDashaAiSynthesisResult,
  NatalDashaLevelScope,
  NatalDashaPromptResult,
  buildNatalDashaFollowUpPrompt,
  buildNatalDashaMasterPrompt,
  buildNatalLifetimeFollowUpPrompt,
  buildNatalLifetimeGeneralPrompt,
  buildPdWindowTransitOverlayGeminiPrompt,
  runGeminiOnlyPdTransitOverlay,
  runNatalDashaAISynthesis
} from '../services/natalDashaPromptBuilder';
import {
  buildKpChartModel,
  buildKpGeneralFollowUpPrompt,
  buildKpGeneralLifetimePrompt,
  buildKpHoraryChart,
  computeKpRulingPlanets,
  evaluateKpGeneralDomains,
  formatKpHoraryBlock,
  formatKpRulingPlanetsBlock
} from '../services/kpAstrologyEngine';
import {
  buildPdSplitPlan,
  evaluatePdSplitTransitOverlay,
  PdWindowTransitOverlayEvaluation
} from '../services/pdTransitOverlayEngine';
import {
  exportLifetimeGeneralReportPdf,
  exportNatalDashaCompletePdf,
  exportSingleNatalDashaReportPdf
} from '../services/natalDashaPdfExport';
// === [ADDON: NATAL_V1_START] ===
import {
  fetchSymbolicLabels,
  getCachedSymbolicLabels,
  saveSymbolicLabel
} from '../natal_v1/symbolicLabelsClient';
// === [ADDON: NATAL_V1_END] ===

type ReportLevelKey = 'md' | 'ad' | `pd-${number}`;
type DualProviderId = 'gemini_pro' | 'claude_fable';
type DualViewFilter = 'both' | 'scores_only' | 'reports_only';

interface FollowUpTurn {
  id: string;
  question: string;
  result: NatalDashaAiSynthesisResult;
  createdAt: string;
}

export interface NatalDashaPromiseViewProps {
  personId: string;
  onSelectPerson?: (newPersonId: string) => void;
  defaultProvider?: LLMProviderId;
  onOpenAskTransit?: (selection: { mdLord?: string; adLord?: string; pdStartDate?: string }) => void;
}

interface LoadedPersonBundle {
  profile: NatalPersonProfileInput;
  placements: NatalPlacementRow[];
  intervals: DashaIntervalItem[];
  savedNotes: DashaEvaluationRecord[];
  // === [ADDON: NATAL_V1_START] ===
  enrichment?: NatalV1EnrichmentInput;
  // === [ADDON: NATAL_V1_END] ===
  restSource: 'live_rest' | 'local_fallback';
  restDurationMs: number;
}

const ASPECT_ICONS: Record<NatalAspectId, React.ReactNode> = {
  career: <Briefcase className="w-4 h-4" />,
  finance: <Coins className="w-4 h-4" />,
  love: <Heart className="w-4 h-4" />,
  family: <Home className="w-4 h-4" />,
  health: <Activity className="w-4 h-4" />,
  litigations: <Scale className="w-4 h-4" />
};

function toneBadgeClasses(tone: AspectPeriodEval['tone']): string {
  switch (tone) {
    case 'High':
      return 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/40';
    case 'Supportive':
      return 'bg-sky-500/15 text-sky-800 dark:text-sky-300 border-sky-500/40';
    case 'Mixed':
      return 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/40';
    case 'Caution':
      return 'bg-rose-500/15 text-rose-800 dark:text-rose-300 border-rose-500/40';
  }
}

function pdOverallBadgeClasses(tone: string): string {
  if (tone.startsWith('Peak')) return 'bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border-emerald-500/40';
  if (tone.startsWith('Productive')) return 'bg-sky-500/20 text-sky-800 dark:text-sky-300 border-sky-500/40';
  if (tone.startsWith('Mixed')) return 'bg-amber-500/20 text-amber-800 dark:text-amber-300 border-amber-500/40';
  return 'bg-rose-500/20 text-rose-800 dark:text-rose-300 border-rose-500/40';
}

function renderSimpleMarkdown(md: string): React.ReactNode {
  const lines = md.split('\n');
  const elements: React.ReactNode[] = [];
  let i = 0;

  const renderInline = (text: string): React.ReactNode[] => {
    const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    return parts.map((part, idx) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return <strong key={idx} className="text-slate-950 dark:text-white font-semibold">{part.slice(2, -2)}</strong>;
      }
      if (part.startsWith('`') && part.endsWith('`')) {
        return <code key={idx} className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-amber-800 dark:text-amber-300 text-xs font-mono">{part.slice(1, -1)}</code>;
      }
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    });
  };

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Markdown table block
    if (trimmed.startsWith('|') && i + 1 < lines.length && lines[i + 1].trim().startsWith('|')) {
      const tableLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        tableLines.push(lines[i].trim());
        i++;
      }
      const rows = tableLines
        .filter(r => !/^\|[\s:|-]+\|$/.test(r))
        .map(r => r.slice(1, -1).split('|').map(c => c.trim()));
      const header = rows[0] || [];
      const body = rows.slice(1);
      elements.push(
        <div key={`tbl-${i}`} className="glass-subpanel overflow-x-auto my-3 rounded-xl">
          <table className="w-full text-xs text-left border-collapse">
            <thead className="glass-header-slab text-amber-800 dark:text-amber-300 border-b border-slate-300/60 dark:border-white/10">
              <tr>
                {header.map((h, cIdx) => (
                  <th key={cIdx} className="px-3 py-2 font-bold whitespace-nowrap">{renderInline(h)}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-300/50 dark:divide-white/10">
              {body.map((row, rIdx) => (
                <tr key={rIdx} className="hover:bg-slate-200/40 dark:hover:bg-white/5">
                  {row.map((cell, cIdx) => (
                    <td key={cIdx} className="px-3 py-2 text-slate-800 dark:text-slate-300 align-top">{renderInline(cell)}</td>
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
        <h4 key={`h3-${i}`} className="text-sm sm:text-base font-bold text-amber-800 dark:text-amber-300 mt-5 mb-2 border-b border-slate-300/60 dark:border-white/10 pb-1">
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
        <ul key={`ul-${i}`} className="list-disc pl-5 space-y-1.5 my-2 text-xs sm:text-sm text-slate-800 dark:text-slate-300">
          {items.map((it, idx) => (
            <li key={idx} className="leading-relaxed">{renderInline(it)}</li>
          ))}
        </ul>
      );
      continue;
    }

    elements.push(
      <p key={`p-${i}`} className="text-xs sm:text-sm text-slate-800 dark:text-slate-300 leading-relaxed my-2">
        {renderInline(trimmed)}
      </p>
    );
    i++;
  }

  return <div className="space-y-1">{elements}</div>;
}

export const NatalDashaPromiseView: React.FC<NatalDashaPromiseViewProps> = ({
  personId,
  onSelectPerson,
  defaultProvider = 'gemini_pro',
  onOpenAskTransit
}) => {
  const [selectedPersonId, setSelectedPersonId] = useState<string>(personId || '001ME');
  const [personsList, setPersonsList] = useState<Array<{
    id?: string;
    person_id?: string;
    label?: string;
    person_name?: string;
    birth_lagna?: string;
    birth_rashi?: string;
  }>>(() => {
    const localObj = storedPersonsData as Record<string, { profile: NatalPersonProfileInput }>;
    return Object.values(localObj).map(x => x.profile);
  });

  const [bundle, setBundle] = useState<LoadedPersonBundle | null>(null);
  const [isLoadingPerson, setIsLoadingPerson] = useState<boolean>(false);
  const [personLoadError, setPersonLoadError] = useState<string | null>(null);

  const [selectedMdIndex, setSelectedMdIndex] = useState<number | undefined>(undefined);
  const [selectedAdIndex, setSelectedAdIndex] = useState<number | undefined>(undefined);
  const [aspectFilter, setAspectFilter] = useState<NatalAspectId | 'all'>('all');
  const [pdDisplayMode, setPdDisplayMode] = useState<'cards' | 'matrix'>('cards');
  const [focusedPdIndex, setFocusedPdIndex] = useState<number | null>(null);

  const [showBaselineSection, setShowBaselineSection] = useState<boolean>(false);
  const [activeVargaTab, setActiveVargaTab] = useState<string>('D10');

  const [focusQuestion, setFocusQuestion] = useState<string>('');
  const [viewDisplayMode, setViewDisplayMode] = useState<DualViewFilter>('both');
  const [activeReportLevel, setActiveReportLevel] = useState<ReportLevelKey>('ad');
  const [activeProviderTab, setActiveProviderTab] = useState<DualProviderId>('gemini_pro');
  const [reportsBySlot, setReportsBySlot] = useState<
    Record<string, Partial<Record<DualProviderId, NatalDashaAiSynthesisResult>>>
  >({});
  const [loadingBySlot, setLoadingBySlot] = useState<
    Record<string, Partial<Record<DualProviderId, boolean>>>
  >({});
  const [followUpsBySlot, setFollowUpsBySlot] = useState<
    Record<string, Partial<Record<DualProviderId, FollowUpTurn[]>>>
  >({});
  const [followUpLoadingBySlot, setFollowUpLoadingBySlot] = useState<
    Record<string, Partial<Record<DualProviderId, boolean>>>
  >({});
  const [followUpDrafts, setFollowUpDrafts] = useState<Record<string, string>>({});
  const [compareWithCompanion, setCompareWithCompanion] = useState<boolean>(true);
  const [extraProviderResult, setExtraProviderResult] = useState<NatalDashaAiSynthesisResult | null>(null);
  const [extraProvider, setExtraProvider] = useState<LLMProviderId>(() => {
    try {
      const saved = localStorage.getItem('astro_llm_provider') as LLMProviderId | null;
      return saved && LLM_PROVIDERS[saved] ? saved : defaultProvider;
    } catch {
      return defaultProvider;
    }
  });
  const [isRunningExtraProvider, setIsRunningExtraProvider] = useState<boolean>(false);

  const [inspectedPrompt, setInspectedPrompt] = useState<{
    levelKey: ReportLevelKey;
    promptResult: NatalDashaPromptResult;
  } | null>(null);
  const [expandedPromptByProvider, setExpandedPromptByProvider] = useState<
    Partial<Record<DualProviderId, boolean>>
  >({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [batchProgress, setBatchProgress] = useState<{
    active: boolean;
    currentLabel: string;
    completed: number;
    total: number;
  } | null>(null);
  const batchCancelRef = useRef<boolean>(false);
  const synthesisControllersRef = useRef<Record<string, AbortController>>({});
  const followUpControllersRef = useRef<Record<string, AbortController>>({});
  const extraProviderControllerRef = useRef<AbortController | null>(null);
  const reportsSectionRef = useRef<HTMLDivElement | null>(null);

  // === GENERAL LIFETIME NATAL PREDICTIONS STATE (FINAL REPORT SECTION — ZERO TRANSITS) ===
  const [lifetimeSystem, setLifetimeSystem] = useState<'parashara_jaimini' | 'kp_system'>('parashara_jaimini');
  const [lifetimeCompareMode, setLifetimeCompareMode] = useState<boolean>(false);
  const [lifetimeCategory, setLifetimeCategory] = useState<LifetimeCategoryId>('marriage');
  const [lifetimeListMode, setLifetimeListMode] = useState<'top4_upcoming_first' | 'all_upcoming' | 'all_life_upcoming_first'>('top4_upcoming_first');
  const [lifetimeQuestion, setLifetimeQuestion] = useState<string>('');
  const [lifetimeHoraryStr, setLifetimeHoraryStr] = useState<string>('');
  const [lifetimeQueryPlace, setLifetimeQueryPlace] = useState<string>('');
  const [lifetimeAdapter, setLifetimeAdapter] = useState<LLMProviderId>(() => {
    try {
      const saved = localStorage.getItem('astro_lifetime_llm_provider') as LLMProviderId | null;
      return saved && LLM_PROVIDERS[saved] ? saved : defaultProvider;
    } catch {
      return defaultProvider;
    }
  });
  const [lifetimeReportsByPerson, setLifetimeReportsByPerson] = useState<
    Record<string, Record<string, NatalDashaAiSynthesisResult>>
  >({});
  const [lifetimeLoadingByPerson, setLifetimeLoadingByPerson] = useState<
    Record<string, Record<string, boolean>>
  >({});
  const [lifetimeFollowUpsByPerson, setLifetimeFollowUpsByPerson] = useState<
    Record<string, Record<string, FollowUpTurn[]>>
  >({});
  const [lifetimeFollowUpLoadingByPerson, setLifetimeFollowUpLoadingByPerson] = useState<
    Record<string, Record<string, boolean>>
  >({});
  const [lifetimeFollowUpDrafts, setLifetimeFollowUpDrafts] = useState<Record<string, string>>({});
  const [lifetimeInspectedPrompt, setLifetimeInspectedPrompt] = useState<NatalDashaPromptResult | null>(null);
  const [lifetimeExpandedPromptByProvider, setLifetimeExpandedPromptByProvider] = useState<
    Record<string, boolean>
  >({});

  // === PD 30/60/90-DAY NATAL + TRANSIT OVERLAY STATE (EPHEMERAL / ZERO PERSISTENCE / GEMINI-ONLY) ===
  const [pdCardTabBySlot, setPdCardTabBySlot] = useState<Record<string, 'natal_overview' | 'transit_overlay'>>({});
  const [pdActiveWindowBySlot, setPdActiveWindowBySlot] = useState<Record<string, 1 | 2>>({});
  const [pdIncidentByWindow, setPdIncidentByWindow] = useState<Record<string, string>>({});
  const [pdOverlayQuestionByWindow, setPdOverlayQuestionByWindow] = useState<Record<string, string>>({});
  const [pdOverlayResultByWindow, setPdOverlayResultByWindow] = useState<Record<string, NatalDashaAiSynthesisResult>>({});
  const [pdOverlayLoadingByWindow, setPdOverlayLoadingByWindow] = useState<Record<string, boolean>>({});
  const [pdOverlayPromptOpenByWindow, setPdOverlayPromptOpenByWindow] = useState<Record<string, boolean>>({});
  const pdOverlayControllersRef = useRef<Record<string, AbortController>>({});
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);

  // Sync incoming personId prop
  useEffect(() => {
    if (personId && personId !== selectedPersonId) {
      setSelectedPersonId(personId);
    }
  }, [personId]);

  useEffect(() => {
    setConfirmDeleteKey(null);
  }, [selectedPersonId, activeReportLevel, activeProviderTab, lifetimeSystem, lifetimeAdapter]);

  const handleDeleteDashaReport = (levelKey: ReportLevelKey, providerId: DualProviderId) => {
    const slotKey = makeSlotKey(levelKey);
    setReportsBySlot(prev => {
      const slot = { ...(prev[slotKey] || {}) };
      delete slot[providerId];
      const next = { ...prev };
      if (Object.keys(slot).length === 0) {
        delete next[slotKey];
      } else {
        next[slotKey] = slot;
      }
      return next;
    });
    setFollowUpsBySlot(prev => {
      const slot = { ...(prev[slotKey] || {}) };
      delete slot[providerId];
      const next = { ...prev };
      if (Object.keys(slot).length === 0) {
        delete next[slotKey];
      } else {
        next[slotKey] = slot;
      }
      return next;
    });
    setExpandedPromptByProvider(prev => {
      const next = { ...prev };
      delete next[providerId];
      return next;
    });
    setConfirmDeleteKey(null);
  };

  const handleDeleteAllDashaReports = () => {
    setReportsBySlot({});
    setFollowUpsBySlot({});
    setExpandedPromptByProvider({});
    setConfirmDeleteKey(null);
  };

  const handleDeletePdOverlayResult = (winKey: string) => {
    setPdOverlayResultByWindow(prev => {
      const next = { ...prev };
      delete next[winKey];
      return next;
    });
    setConfirmDeleteKey(null);
  };

  // === [ADDON: NATAL_V1_START] ===
  const [symbolicLabels, setSymbolicLabels] = useState<Record<string, string>>(() => getCachedSymbolicLabels());
  const [isEditingPersonLabel, setIsEditingPersonLabel] = useState<boolean>(false);
  const [personLabelDraft, setPersonLabelDraft] = useState<string>('');
  const [confirmDeletePersonId, setConfirmDeletePersonId] = useState<string | null>(null);
  const [isDeletingPerson, setIsDeletingPerson] = useState<boolean>(false);
  const [confirmDeleteLevelKey, setConfirmDeleteLevelKey] = useState<string | null>(null);
  const [confirmDeleteLifetimeKey, setConfirmDeleteLifetimeKey] = useState<string | null>(null);

  // 1. Fetch all available Person IDs from live REST API & stay synced with NatalV1Studio changes
  useEffect(() => {
    let active = true;
    const fetchPersonsList = () => {
      fetch('/api/persons')
        .then(r => (r.ok ? r.json() : null))
        .then(json => {
          if (!active || !json?.persons?.length) return;
          setPersonsList(json.persons);
          setSelectedPersonId(prev =>
            json.persons.some((p: any) => (p.id || p.person_id) === prev)
              ? prev
              : (json.persons[0]?.id || json.persons[0]?.person_id || '001ME')
          );
        })
        .catch(() => {});
      fetchSymbolicLabels().then(labels => {
        if (active) setSymbolicLabels(labels);
      });
    };
    const onLabelsUpdated = (e: Event) => {
      const detail = (e as CustomEvent<Record<string, string>>)?.detail;
      if (detail && typeof detail === 'object') {
        setSymbolicLabels(detail);
      } else {
        fetchSymbolicLabels().then(labels => {
          if (active) setSymbolicLabels(labels);
        });
      }
    };
    fetchPersonsList();
    window.addEventListener('astro-persons-updated', fetchPersonsList);
    window.addEventListener('astro-labels-updated', onLabelsUpdated);
    return () => {
      active = false;
      window.removeEventListener('astro-persons-updated', fetchPersonsList);
      window.removeEventListener('astro-labels-updated', onLabelsUpdated);
    };
  }, []);
  // === [ADDON: NATAL_V1_END] ===

  // 2. Whenever selectedPersonId changes, execute live REST calls:
  //    GET /api/persons/:id + POST /api/horoscope/query + GET /api/dasha/notes
  useEffect(() => {
    let cancelled = false;
    const pid = selectedPersonId || '001ME';
    setIsLoadingPerson(true);
    setPersonLoadError(null);
    setExtraProviderResult(null);
    setFocusedPdIndex(null);
    setInspectedPrompt(null);
    setConfirmDeleteLevelKey(null);
    setConfirmDeleteLifetimeKey(null);
    // Wipe ephemeral PD personal incidents & overlay states on person switch (zero persistence)
    Object.values(pdOverlayControllersRef.current).forEach(ctrl => {
      try {
        ctrl.abort();
      } catch {}
    });
    pdOverlayControllersRef.current = {};
    setPdIncidentByWindow({});
    setPdOverlayQuestionByWindow({});
    setPdOverlayResultByWindow({});
    setPdOverlayLoadingByWindow({});
    setPdOverlayPromptOpenByWindow({});

    const loadPersonViaRest = async () => {
      const t0 = performance.now();
      // === [ADDON: NATAL_V1_START] ===
      const localRecord =
        (ingestedPersonsRegistry as Record<string, any>)[pid] ||
        (storedPersonsData as Record<string, any>)[pid] ||
        (storedPersonsData as Record<string, any>)['001ME'];

      let profile: NatalPersonProfileInput = localRecord?.profile;
      let placements: NatalPlacementRow[] = localRecord?.placements || [];
      let intervals: DashaIntervalItem[] = [];
      let enrichment: NatalV1EnrichmentInput | undefined = localRecord?.enrichment;
      let restSource: 'live_rest' | 'local_fallback' = 'local_fallback';

      try {
        const personRes = await fetch(`/api/persons/${encodeURIComponent(pid)}`);
        if (personRes.ok) {
          const personJson = await personRes.json();
          if (personJson?.success && personJson?.person?.profile) {
            profile = personJson.person.profile;
            placements = personJson.person.placements || [];
            if (personJson.person.enrichment) {
              enrichment = personJson.person.enrichment;
            }
            restSource = 'live_rest';
          }
        }

        const hasDob = Boolean(profile?.date_of_birth && /^\d{4}-\d{2}-\d{2}$/.test(profile.date_of_birth));
        const dobYear = hasDob ? (parseInt(profile.date_of_birth!.slice(0, 4), 10) || 1976) : 1900;
        const startIso = hasDob ? profile.date_of_birth! : '1900-01-01';
        const endIso = hasDob ? `${dobYear + 112}-12-31` : '2150-12-31';

        const queryRes = await fetch('/api/horoscope/query', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            person_id: pid,
            start_date: startIso,
            end_date: endIso,
            format: 'full'
          })
        });

        if (queryRes.ok) {
          const queryJson = await queryRes.json();
          if (queryJson?.person_profile) profile = queryJson.person_profile;
          const d1 = queryJson?.natal_placements?.D1_rashi_chart?.bodies || [];
          const d9 = queryJson?.natal_placements?.D9_navamsha_chart?.bodies || [];
          if (d1.length > 0 || d9.length > 0) {
            placements = [
              ...d1.map((b: any) => ({ ...b, chart_type: 'D1' })),
              ...d9.map((b: any) => ({ ...b, chart_type: 'D9' }))
            ];
          }
          if (Array.isArray(queryJson?.vimshottari_dasha_intervals?.intervals)) {
            intervals = queryJson.vimshottari_dasha_intervals.intervals;
          }
          if (queryJson?.natal_v1_enrichment) {
            enrichment = queryJson.natal_v1_enrichment;
          }
          restSource = 'live_rest';
        }
      } catch (err: any) {
        if (!cancelled) {
          setPersonLoadError(err?.message || 'REST query failed; using local person fallback.');
        }
      }

      const savedNotes = await fetchDashaEvaluations('', pid).catch(() => []);
      if (cancelled) return;

      const elapsed = Math.round(performance.now() - t0);
      setSelectedMdIndex(undefined);
      setSelectedAdIndex(undefined);
      setBundle({
        profile,
        placements,
        intervals,
        savedNotes,
        enrichment,
        restSource,
        restDurationMs: elapsed
      });
      setIsLoadingPerson(false);
      // === [ADDON: NATAL_V1_END] ===
    };

    loadPersonViaRest();
    return () => {
      cancelled = true;
    };
  }, [selectedPersonId]);

  const handlePersonDropdownChange = (newPid: string) => {
    setConfirmDeletePersonId(null);
    setSelectedPersonId(newPid);
    if (onSelectPerson) {
      onSelectPerson(newPid);
    }
  };

  const handleConfirmDeletePerson = async (targetId: string) => {
    setIsDeletingPerson(true);
    setPersonLoadError(null);
    try {
      const res = await deletePersonProfile(targetId);
      if (!res.success) {
        setPersonLoadError(res.error || `Failed to delete profile ${targetId}.`);
        setConfirmDeletePersonId(null);
        return;
      }

      // Clean up per-person React state caches
      setReportsBySlot(prev => {
        const next: typeof prev = {};
        for (const [k, v] of Object.entries(prev)) {
          if (!k.startsWith(`${targetId}|`)) next[k] = v;
        }
        return next;
      });
      setFollowUpsBySlot(prev => {
        const next: typeof prev = {};
        for (const [k, v] of Object.entries(prev)) {
          if (!k.startsWith(`${targetId}|`)) next[k] = v;
        }
        return next;
      });
      setLifetimeReportsByPerson(prev => {
        if (!prev[targetId]) return prev;
        const next = { ...prev };
        delete next[targetId];
        return next;
      });
      setLifetimeFollowUpsByPerson(prev => {
        if (!prev[targetId]) return prev;
        const next = { ...prev };
        delete next[targetId];
        return next;
      });
      setSymbolicLabels(prev => {
        if (!prev[targetId]) return prev;
        const next = { ...prev };
        delete next[targetId];
        return next;
      });

      const remaining = personsList.filter(p => (p.id || p.person_id) !== targetId);
      setPersonsList(remaining);
      setConfirmDeletePersonId(null);
      setIsEditingPersonLabel(false);

      const nextFallback = remaining[0]?.id || remaining[0]?.person_id || '001ME';
      handlePersonDropdownChange(nextFallback);
    } catch (err: any) {
      setPersonLoadError(err?.message || `Failed to delete profile ${targetId}.`);
      setConfirmDeletePersonId(null);
    } finally {
      setIsDeletingPerson(false);
    }
  };

  // Compute deterministic purely-natal evaluation
  const { dashaTree, evaluation } = useMemo(() => {
    const fallbackRecord =
      (ingestedPersonsRegistry as Record<string, any>)[selectedPersonId] ||
      (storedPersonsData as Record<string, any>)[selectedPersonId] ||
      (storedPersonsData as Record<string, any>)['001ME'];
    const profile = bundle?.profile || fallbackRecord.profile;
    const placements = bundle?.placements || fallbackRecord.placements;
    return evaluateNatalDashaPromise({
      personId: profile.person_id || selectedPersonId,
      profile,
      placements,
      apiIntervals: bundle?.intervals,
      savedNotes: bundle?.savedNotes || [],
      // === [ADDON: NATAL_V1_START] ===
      enrichment: bundle?.enrichment,
      // === [ADDON: NATAL_V1_END] ===
      selectedMdIndex,
      selectedAdIndex
    });
  }, [bundle, selectedPersonId, selectedMdIndex, selectedAdIndex]);

  const rawPlacementsResolved = useMemo(() => {
    return (
      bundle?.placements ||
      ((ingestedPersonsRegistry as Record<string, any>)[selectedPersonId]?.placements ??
        (storedPersonsData as Record<string, any>)[selectedPersonId]?.placements ??
        [])
    );
  }, [bundle, selectedPersonId]);

  const makeSlotKey = (levelKey: ReportLevelKey): string => {
    const mdIdx = evaluation.selectedMd.index;
    const adIdx = evaluation.selectedAd.index;
    if (levelKey === 'md') {
      return `${evaluation.personId}|md-${mdIdx}`;
    }
    return `${evaluation.personId}|md-${mdIdx}|ad-${adIdx}|${levelKey}`;
  };

  const buildPromptForLevel = (levelKey: ReportLevelKey, overrideQuestion?: string): NatalDashaPromptResult => {
    let scope: NatalDashaLevelScope = 'ad';
    let pdIndex: number | undefined;
    if (levelKey === 'md') {
      scope = 'md';
    } else if (levelKey === 'ad') {
      scope = 'ad';
    } else if (levelKey.startsWith('pd-')) {
      scope = 'pd';
      pdIndex = Number(levelKey.slice(3)) || 1;
    }

    return buildNatalDashaMasterPrompt({
      evaluation,
      rawPlacements: rawPlacementsResolved,
      focusQuestion: overrideQuestion !== undefined ? overrideQuestion : focusQuestion,
      aspectFilter,
      scope,
      pdIndex
    });
  };

  // Active prompt for the currently selected tab in Delivered Reports section
  const activeLevelPrompt = useMemo(() => {
    return buildPromptForLevel(activeReportLevel);
  }, [evaluation, rawPlacementsResolved, focusQuestion, aspectFilter, activeReportLevel]);

  const visibleAspectIds = aspectFilter === 'all' ? NATAL_ASPECT_ORDER : [aspectFilter];
  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);

  const lifetimeEval = useMemo(() => {
    return evaluateLifetimeNatalWindows(evaluation, dashaTree, todayIso);
  }, [evaluation, dashaTree, todayIso]);

  const kpModel = useMemo(() => {
    return buildKpChartModel(evaluation, rawPlacementsResolved, {
      kpSnapshot: bundle?.enrichment?.kpSnapshot,
      profile: evaluation.profile as any
    });
  }, [evaluation, rawPlacementsResolved, bundle?.enrichment?.kpSnapshot]);

  const kpDomains = useMemo(() => {
    return evaluateKpGeneralDomains(kpModel, lifetimeEval, dashaTree);
  }, [kpModel, lifetimeEval, dashaTree]);

  const kpRulingPlanets = useMemo(() => {
    return computeKpRulingPlanets({
      timestampIso: todayIso,
      queryPlace: lifetimeQueryPlace.trim() || evaluation.profile?.place_of_birth || undefined
    });
  }, [todayIso, lifetimeQueryPlace, evaluation.profile?.place_of_birth]);

  const kpHoraryResult = useMemo(() => {
    const num = parseInt(lifetimeHoraryStr.trim(), 10);
    if (!Number.isFinite(num) || num < 1 || num > 249) return null;
    return buildKpHoraryChart({
      horaryNumber: num,
      queryDateIso: todayIso,
      queryPlace: lifetimeQueryPlace.trim() || evaluation.profile?.place_of_birth || undefined
    });
  }, [lifetimeHoraryStr, todayIso, lifetimeQueryPlace, evaluation.profile?.place_of_birth]);

  const resolveLifetimeSlotKey = (
    sys: 'parashara_jaimini' | 'kp_system',
    providerId: LLMProviderId
  ) => (sys === 'kp_system' ? `kp_${providerId}` : providerId);

  const activeLifetimePrompt = useMemo(() => {
    if (lifetimeSystem === 'kp_system') {
      return buildKpGeneralLifetimePrompt({
        evaluation,
        lifetimeEval,
        dashaTree,
        kpModel,
        kpDomains,
        includeKpTransits: false,
        focusQuestion: lifetimeQuestion,
        todayIso,
        rulingPlanets: kpRulingPlanets,
        horaryResult: kpHoraryResult
      });
    }
    return buildNatalLifetimeGeneralPrompt({
      evaluation,
      rawPlacements: rawPlacementsResolved,
      dashaTree,
      lifetimeEval,
      focusQuestion: lifetimeQuestion
    });
  }, [
    lifetimeSystem,
    evaluation,
    rawPlacementsResolved,
    dashaTree,
    lifetimeEval,
    kpModel,
    kpDomains,
    lifetimeQuestion,
    todayIso,
    kpRulingPlanets,
    kpHoraryResult
  ]);

  const curatedQuestions = [
    `Do I get married or form a lasting partnership during ${evaluation.selectedMd.cleanMdLord} MD (${evaluation.selectedAd.cleanAdLord} AD)?`,
    `Will I face litigation, court disputes, or legal setbacks in ${evaluation.selectedMd.cleanMdLord} MD > ${evaluation.selectedAd.cleanAdLord} AD?`,
    `What career rise, job shift, or authority changes are promised in ${evaluation.selectedMd.cleanMdLord} MD > ${evaluation.selectedAd.cleanAdLord} AD?`,
    `What wealth accumulation, property, or debt outcomes unfold during this period?`,
    `Which health vulnerabilities or recovery markers appear here?`
  ];

  const relativeImpactFollowUpQuestions = [
    'Rank all 6 life aspects (Career, Finance, Love, Family, Health, Litigations) by relative impact magnitude in your prediction.',
    'Compare the net upside vs downside friction in your prediction — which force dominates and by what margin?',
    'Which specific D1, D9, or Divisional Varga placement is driving the strongest relative impact here?',
    'How does the impact of this window compare relative to adjacent Dasha sub-periods?'
  ];

  const resolveScopeParams = (levelKey: ReportLevelKey): { scope: NatalDashaLevelScope; pdIndex?: number } => {
    if (levelKey === 'md') return { scope: 'md' };
    if (levelKey === 'ad') return { scope: 'ad' };
    if (levelKey.startsWith('pd-')) {
      return { scope: 'pd', pdIndex: Number(levelKey.slice(3)) || 1 };
    }
    return { scope: 'ad' };
  };

  const scrollToDeliveredReports = () => {
    if (viewDisplayMode === 'scores_only') {
      setViewDisplayMode('both');
    }
    setTimeout(() => {
      reportsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const handleInspectLevelPrompt = (levelKey: ReportLevelKey) => {
    const promptResult = buildPromptForLevel(levelKey);
    setActiveReportLevel(levelKey);
    setInspectedPrompt({ levelKey, promptResult });
    scrollToDeliveredReports();
  };

  const handleCancelDashaLevel = (
    levelKey: ReportLevelKey,
    providers: DualProviderId[] = ['gemini_pro', 'claude_fable']
  ) => {
    const slotKey = makeSlotKey(levelKey);
    for (const providerId of providers) {
      const ctrlKey = `${slotKey}|${providerId}`;
      const ctrl = synthesisControllersRef.current[ctrlKey];
      if (ctrl) {
        try {
          ctrl.abort();
        } catch {}
        delete synthesisControllersRef.current[ctrlKey];
      }
    }
    setLoadingBySlot(prev => ({
      ...prev,
      [slotKey]: {
        ...(prev[slotKey] || {}),
        ...Object.fromEntries(providers.map(p => [p, false]))
      }
    }));
  };

  const handleAskDashaLevel = async (
    levelKey: ReportLevelKey,
    providers: DualProviderId[],
    options?: { overrideQuestion?: string; skipScroll?: boolean }
  ) => {
    const slotKey = makeSlotKey(levelKey);
    const qToAsk = options?.overrideQuestion !== undefined ? options.overrideQuestion : focusQuestion;
    if (options?.overrideQuestion !== undefined) {
      setFocusQuestion(options.overrideQuestion);
    }

    const promptResult = buildPromptForLevel(levelKey, qToAsk);
    setActiveReportLevel(levelKey);
    if (providers.length === 1) {
      setActiveProviderTab(providers[0]);
    }
    setExtraProviderResult(null);

    if (!options?.skipScroll) {
      scrollToDeliveredReports();
    }

    setLoadingBySlot(prev => ({
      ...prev,
      [slotKey]: {
        ...(prev[slotKey] || {}),
        ...Object.fromEntries(providers.map(p => [p, true]))
      }
    }));

    await Promise.all(
      providers.map(async providerId => {
        const ctrlKey = `${slotKey}|${providerId}`;
        if (synthesisControllersRef.current[ctrlKey]) {
          try {
            synthesisControllersRef.current[ctrlKey].abort();
          } catch {}
        }
        const controller = new AbortController();
        synthesisControllersRef.current[ctrlKey] = controller;

        try {
          const res = await runNatalDashaAISynthesis({
            providerId,
            prompt: promptResult.prompt,
            systemInstruction: promptResult.systemInstruction,
            abortSignal: controller.signal
          });
          setReportsBySlot(prev => ({
            ...prev,
            [slotKey]: {
              ...(prev[slotKey] || {}),
              [providerId]: res
            }
          }));
        } finally {
          if (synthesisControllersRef.current[ctrlKey] === controller) {
            delete synthesisControllersRef.current[ctrlKey];
          }
          setLoadingBySlot(prev => ({
            ...prev,
            [slotKey]: {
              ...(prev[slotKey] || {}),
              [providerId]: false
            }
          }));
        }
      })
    );
  };

  const buildFollowUpPromptForProvider = (
    levelKey: ReportLevelKey,
    providerId: DualProviderId,
    questionText: string
  ): NatalDashaPromptResult | null => {
    const slotKey = makeSlotKey(levelKey);
    const slotReports = reportsBySlot[slotKey] || {};
    const targetReport = slotReports[providerId];
    if (!targetReport?.success) return null;

    const otherProvider: DualProviderId = providerId === 'gemini_pro' ? 'claude_fable' : 'gemini_pro';
    const otherReport = slotReports[otherProvider];
    const priorFollowUps = (followUpsBySlot[slotKey]?.[providerId] || [])
      .filter(t => t.result.success)
      .map(t => ({ question: t.question, answerMarkdown: t.result.answerMarkdown }));

    const { scope, pdIndex } = resolveScopeParams(levelKey);

    return buildNatalDashaFollowUpPrompt({
      evaluation,
      rawPlacements: rawPlacementsResolved,
      followUpQuestion: questionText,
      aspectFilter,
      scope,
      pdIndex,
      followUpContext: {
        targetProviderLabel: providerId === 'gemini_pro' ? 'Google Gemini Pro' : 'Claude Fable 5.1 (Phabble)',
        priorPredictionMarkdown: targetReport.answerMarkdown,
        alternatePrediction:
          compareWithCompanion && otherReport?.success
            ? {
                providerLabel: otherProvider === 'gemini_pro' ? 'Google Gemini Pro' : 'Claude Fable 5.1 (Phabble)',
                markdown: otherReport.answerMarkdown
              }
            : undefined,
        priorFollowUps
      }
    });
  };

  const handleCancelFollowUp = (
    levelKey: ReportLevelKey,
    providers: DualProviderId[] = ['gemini_pro', 'claude_fable']
  ) => {
    const slotKey = makeSlotKey(levelKey);
    for (const providerId of providers) {
      const ctrlKey = `${slotKey}|${providerId}`;
      const ctrl = followUpControllersRef.current[ctrlKey];
      if (ctrl) {
        try {
          ctrl.abort();
        } catch {}
        delete followUpControllersRef.current[ctrlKey];
      }
    }
    setFollowUpLoadingBySlot(prev => ({
      ...prev,
      [slotKey]: {
        ...(prev[slotKey] || {}),
        ...Object.fromEntries(providers.map(p => [p, false]))
      }
    }));
  };

  const handleAskFollowUp = async (
    levelKey: ReportLevelKey,
    providers: DualProviderId[],
    questionText: string,
    draftKeyToClear?: string
  ) => {
    const cleanQ = questionText.trim();
    if (!cleanQ) return;

    const slotKey = makeSlotKey(levelKey);
    const eligibleProviders = providers.filter(p => Boolean(reportsBySlot[slotKey]?.[p]?.success));
    if (eligibleProviders.length === 0) return;

    if (draftKeyToClear) {
      setFollowUpDrafts(prev => ({ ...prev, [draftKeyToClear]: '' }));
    }

    setFollowUpLoadingBySlot(prev => ({
      ...prev,
      [slotKey]: {
        ...(prev[slotKey] || {}),
        ...Object.fromEntries(eligibleProviders.map(p => [p, true]))
      }
    }));

    await Promise.all(
      eligibleProviders.map(async providerId => {
        const followUpPrompt = buildFollowUpPromptForProvider(levelKey, providerId, cleanQ);
        if (!followUpPrompt) {
          setFollowUpLoadingBySlot(prev => ({
            ...prev,
            [slotKey]: { ...(prev[slotKey] || {}), [providerId]: false }
          }));
          return;
        }

        const ctrlKey = `${slotKey}|${providerId}`;
        if (followUpControllersRef.current[ctrlKey]) {
          try {
            followUpControllersRef.current[ctrlKey].abort();
          } catch {}
        }
        const controller = new AbortController();
        followUpControllersRef.current[ctrlKey] = controller;

        try {
          const res = await runNatalDashaAISynthesis({
            providerId,
            prompt: followUpPrompt.prompt,
            systemInstruction: followUpPrompt.systemInstruction,
            abortSignal: controller.signal
          });

          if (!res.cancelled && !controller.signal.aborted) {
            const turn: FollowUpTurn = {
              id: `${Date.now()}-${providerId}-${Math.random().toString(36).slice(2, 6)}`,
              question: cleanQ,
              result: res,
              createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            };

            setFollowUpsBySlot(prev => ({
              ...prev,
              [slotKey]: {
                ...(prev[slotKey] || {}),
                [providerId]: [...(prev[slotKey]?.[providerId] || []), turn]
              }
            }));
          }
        } finally {
          if (followUpControllersRef.current[ctrlKey] === controller) {
            delete followUpControllersRef.current[ctrlKey];
          }
          setFollowUpLoadingBySlot(prev => ({
            ...prev,
            [slotKey]: { ...(prev[slotKey] || {}), [providerId]: false }
          }));
        }
      })
    );
  };

  const handleInspectFollowUpPrompt = (
    levelKey: ReportLevelKey,
    providerId: DualProviderId,
    questionText: string
  ) => {
    const q = questionText.trim() || relativeImpactFollowUpQuestions[0];
    const promptResult = buildFollowUpPromptForProvider(levelKey, providerId, q);
    if (!promptResult) return;
    setInspectedPrompt({ levelKey, promptResult });
  };

  const handleRunAllLevelsBatch = async () => {
    const levels: Array<{ key: ReportLevelKey; label: string }> = [
      { key: 'md', label: `${evaluation.selectedMd.cleanMdLord} MD` },
      { key: 'ad', label: `${evaluation.selectedMd.cleanMdLord}–${evaluation.selectedAd.cleanAdLord} AD` },
      ...evaluation.pdWalkthrough.map(item => ({
        key: `pd-${item.pdOption.index}` as ReportLevelKey,
        label: `PD #${item.pdOption.index} (${item.pdSummary.planet})`
      }))
    ];

    batchCancelRef.current = false;
    const totalCalls = levels.length * 2;
    let completed = 0;
    setBatchProgress({
      active: true,
      currentLabel: `Starting ${levels[0].label} (Gemini + Fable)...`,
      completed: 0,
      total: totalCalls
    });
    scrollToDeliveredReports();

    for (const lvl of levels) {
      if (batchCancelRef.current) break;
      setActiveReportLevel(lvl.key);
      setBatchProgress({
        active: true,
        currentLabel: `${lvl.label} — Gemini Pro & Claude Fable 5.1`,
        completed,
        total: totalCalls
      });
      await handleAskDashaLevel(lvl.key, ['gemini_pro', 'claude_fable'], { skipScroll: true });
      if (batchCancelRef.current) break;
      completed += 2;
    }

    setBatchProgress(null);
  };

  const handleStopBatch = () => {
    batchCancelRef.current = true;
    Object.values(synthesisControllersRef.current).forEach(ctrl => {
      try {
        ctrl.abort();
      } catch {}
    });
    synthesisControllersRef.current = {};
    setBatchProgress(null);
  };

  const handleCancelExtraProvider = () => {
    if (extraProviderControllerRef.current) {
      try {
        extraProviderControllerRef.current.abort();
      } catch {}
      extraProviderControllerRef.current = null;
    }
    setIsRunningExtraProvider(false);
  };

  const handleRunExtraProvider = async () => {
    if (extraProviderControllerRef.current) {
      try {
        extraProviderControllerRef.current.abort();
      } catch {}
    }
    const controller = new AbortController();
    extraProviderControllerRef.current = controller;
    setIsRunningExtraProvider(true);
    setExtraProviderResult(null);
    scrollToDeliveredReports();
    try {
      const res = await runNatalDashaAISynthesis({
        providerId: extraProvider,
        prompt: activeLevelPrompt.prompt,
        systemInstruction: activeLevelPrompt.systemInstruction,
        abortSignal: controller.signal
      });
      setExtraProviderResult(res);
    } finally {
      if (extraProviderControllerRef.current === controller) {
        extraProviderControllerRef.current = null;
      }
      setIsRunningExtraProvider(false);
    }
  };

  const handleCopyText = (key: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleDeleteDashaLevelReport = (targetSlotKey: string, providerId: DualProviderId) => {
    setReportsBySlot(prev => {
      const slotReports = { ...(prev[targetSlotKey] || {}) };
      delete slotReports[providerId];
      const next = { ...prev };
      if (Object.keys(slotReports).length === 0) {
        delete next[targetSlotKey];
      } else {
        next[targetSlotKey] = slotReports;
      }
      return next;
    });
    setFollowUpsBySlot(prev => {
      const slotFus = { ...(prev[targetSlotKey] || {}) };
      delete slotFus[providerId];
      const next = { ...prev };
      if (Object.keys(slotFus).length === 0) {
        delete next[targetSlotKey];
      } else {
        next[targetSlotKey] = slotFus;
      }
      return next;
    });
    setExpandedPromptByProvider(prev => ({ ...prev, [providerId]: false }));
    setConfirmDeleteLevelKey(null);
  };

  const handleDeleteLifetimeReport = (pid: string, ltSlotKey: string) => {
    setLifetimeReportsByPerson(prev => {
      const personReports = { ...(prev[pid] || {}) };
      delete personReports[ltSlotKey];
      const next = { ...prev };
      if (Object.keys(personReports).length === 0) {
        delete next[pid];
      } else {
        next[pid] = personReports;
      }
      return next;
    });
    setLifetimeFollowUpsByPerson(prev => {
      const personFus = { ...(prev[pid] || {}) };
      delete personFus[ltSlotKey];
      const next = { ...prev };
      if (Object.keys(personFus).length === 0) {
        delete next[pid];
      } else {
        next[pid] = personFus;
      }
      return next;
    });
    setLifetimeExpandedPromptByProvider(prev => ({ ...prev, [ltSlotKey]: false }));
    setLifetimeCompareMode(false);
    setConfirmDeleteLifetimeKey(null);
  };

  const handleDownloadAllReportsMarkdown = () => {
    const levels: Array<{ key: ReportLevelKey; title: string }> = [
      {
        key: 'md',
        title: `Mahadasha: ${evaluation.selectedMd.cleanMdLord} (${evaluation.selectedMd.startDate} to ${evaluation.selectedMd.endDate})`
      },
      {
        key: 'ad',
        title: `Antardasha: ${evaluation.selectedMd.cleanMdLord}–${evaluation.selectedAd.cleanAdLord} (${evaluation.selectedAd.startDate} to ${evaluation.selectedAd.endDate})`
      },
      ...evaluation.pdWalkthrough.map(item => ({
        key: `pd-${item.pdOption.index}` as ReportLevelKey,
        title: `PD #${item.pdOption.index}: ${item.pdSummary.planet} (${item.pdOption.startDate} to ${item.pdOption.endDate}, ${item.pdOption.totalDays}d)`
      }))
    ];

    const blocks: string[] = [
      `# Natal Dasha–Bhukti AI Prediction Dossier — ${evaluation.personId}`,
      `- Lagna: ${evaluation.lagnaSign} | Rashi: ${evaluation.moonSign} | Star: ${evaluation.janmaStar}`,
      `- Scope: ${evaluation.selectedMd.cleanMdLord} MD > ${evaluation.selectedAd.cleanAdLord} AD`,
      `- Purely Natal (Zero Gochara Transits)`,
      ''
    ];

    let count = 0;
    for (const lvl of levels) {
      const slotKey = makeSlotKey(lvl.key);
      const slot = reportsBySlot[slotKey];
      const followUps = followUpsBySlot[slotKey];
      if (!slot) continue;
      if (slot.gemini_pro?.success || slot.claude_fable?.success) {
        blocks.push(`---\n## ${lvl.title}\n`);
      }
      if (slot.gemini_pro?.success) {
        count++;
        blocks.push(`### Google Gemini Pro (${slot.gemini_pro.modelUsed})\n\n${slot.gemini_pro.answerMarkdown}\n`);
        for (const t of followUps?.gemini_pro || []) {
          if (t.result.success) {
            blocks.push(`#### Follow-Up Question (Gemini): ${t.question}\n\n${t.result.answerMarkdown}\n`);
          }
        }
      }
      if (slot.claude_fable?.success) {
        count++;
        blocks.push(`### Claude Fable 5.1 (${slot.claude_fable.modelUsed})\n\n${slot.claude_fable.answerMarkdown}\n`);
        for (const t of followUps?.claude_fable || []) {
          if (t.result.success) {
            blocks.push(`#### Follow-Up Question (Fable): ${t.question}\n\n${t.result.answerMarkdown}\n`);
          }
        }
      }
    }

    const lReports = lifetimeReportsByPerson[evaluation.personId] || {};
    const lFollowUps = lifetimeFollowUpsByPerson[evaluation.personId] || {};
    const lProvidersWithSuccess = (Object.keys(lReports) as LLMProviderId[]).filter(
      p => Boolean(lReports[p]?.success)
    );
    if (lProvidersWithSuccess.length > 0) {
      blocks.push(`---\n## General Lifetime Natal Predictions (Entire Life Stream — Upcoming First, Past Last)\n`);
      for (const provId of lProvidersWithSuccess) {
        const rep = lReports[provId]!;
        const provLabel = LLM_PROVIDERS[provId]?.name || provId;
        count++;
        blocks.push(`### ${provLabel} (${rep.modelUsed})\n\n${rep.answerMarkdown}\n`);
        for (const t of lFollowUps[provId] || []) {
          if (t.result.success) {
            blocks.push(`#### Lifetime Follow-Up (${provLabel}): ${t.question}\n\n${t.result.answerMarkdown}\n`);
          }
        }
      }
    }

    if (count === 0) return;

    const blob = new Blob([blocks.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${evaluation.personId}_${evaluation.selectedMd.cleanMdLord}_${evaluation.selectedAd.cleanAdLord}_Natal_AI_Reports.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSelectLifetimeAdapter = (nextAdapter: LLMProviderId) => {
    setLifetimeAdapter(nextAdapter);
    try {
      localStorage.setItem('astro_lifetime_llm_provider', nextAdapter);
    } catch {
      // ignore storage failure
    }
  };

  const handleAskLifetimeGeneral = async (
    overrideQuestion?: string,
    overrideAdapter?: LLMProviderId
  ) => {
    const pid = evaluation.personId;
    const providerId = overrideAdapter || lifetimeAdapter;
    const slotKey = resolveLifetimeSlotKey(lifetimeSystem, providerId);
    const qToAsk = overrideQuestion !== undefined ? overrideQuestion : lifetimeQuestion;
    if (overrideQuestion !== undefined) {
      setLifetimeQuestion(overrideQuestion);
    }
    const promptResult =
      lifetimeSystem === 'kp_system'
        ? buildKpGeneralLifetimePrompt({
            evaluation,
            lifetimeEval,
            dashaTree,
            kpModel,
            kpDomains,
            includeKpTransits: false,
            focusQuestion: qToAsk,
            todayIso,
            rulingPlanets: kpRulingPlanets,
            horaryResult: kpHoraryResult
          })
        : buildNatalLifetimeGeneralPrompt({
            evaluation,
            rawPlacements: rawPlacementsResolved,
            dashaTree,
            lifetimeEval,
            focusQuestion: qToAsk
          });

    setLifetimeLoadingByPerson(prev => ({
      ...prev,
      [pid]: {
        ...(prev[pid] || {}),
        [slotKey]: true
      }
    }));

    const res = await runNatalDashaAISynthesis({
      providerId,
      prompt: promptResult.prompt,
      systemInstruction: promptResult.systemInstruction
    });

    setLifetimeReportsByPerson(prev => ({
      ...prev,
      [pid]: {
        ...(prev[pid] || {}),
        [slotKey]: res
      }
    }));
    setLifetimeLoadingByPerson(prev => ({
      ...prev,
      [pid]: {
        ...(prev[pid] || {}),
        [slotKey]: false
      }
    }));
  };

  const handleAskLifetimeFollowUp = async (
    providerId: LLMProviderId,
    questionText: string,
    draftKeyToClear?: string
  ) => {
    const cleanQ = questionText.trim();
    if (!cleanQ) return;
    const pid = evaluation.personId;
    const slotKey = resolveLifetimeSlotKey(lifetimeSystem, providerId);
    const targetRep = lifetimeReportsByPerson[pid]?.[slotKey];
    if (!targetRep?.success) return;

    if (draftKeyToClear) {
      setLifetimeFollowUpDrafts(prev => ({ ...prev, [draftKeyToClear]: '' }));
    }

    setLifetimeFollowUpLoadingByPerson(prev => ({
      ...prev,
      [pid]: {
        ...(prev[pid] || {}),
        [slotKey]: true
      }
    }));

    const priorFups = (lifetimeFollowUpsByPerson[pid]?.[slotKey] || [])
      .filter(t => t.result.success)
      .map(t => ({ question: t.question, answerMarkdown: t.result.answerMarkdown }));

    const kpFollowUpQuestion = (() => {
      if (lifetimeSystem !== 'kp_system') return cleanQ;
      const extras = [formatKpRulingPlanetsBlock(kpRulingPlanets)];
      if (kpHoraryResult) extras.push(formatKpHoraryBlock(kpHoraryResult));
      return `${cleanQ}\n\n[LIVE QUERY RULING PLANETS / HORARY SNAPSHOT]\n${extras.join('\n\n')}`;
    })();

    const fuPrompt =
      lifetimeSystem === 'kp_system'
        ? buildKpGeneralFollowUpPrompt({
            basePrompt: targetRep.promptSent || activeLifetimePrompt.prompt,
            baseSystemInstruction: targetRep.systemInstruction || activeLifetimePrompt.systemInstruction,
            priorReportMarkdown: targetRep.answerMarkdown,
            priorFollowUps: priorFups,
            followUpQuestion: kpFollowUpQuestion,
            includeKpTransits: false,
            providerLabel: LLM_PROVIDERS[providerId]?.name || providerId
          })
        : buildNatalLifetimeFollowUpPrompt({
            evaluation,
            rawPlacements: rawPlacementsResolved,
            dashaTree,
            lifetimeEval,
            followUpQuestion: cleanQ,
            followUpContext: {
              targetProviderLabel: LLM_PROVIDERS[providerId]?.name || providerId,
              priorPredictionMarkdown: targetRep.answerMarkdown,
              priorFollowUps: priorFups
            }
          });

    const res = await runNatalDashaAISynthesis({
      providerId,
      prompt: fuPrompt.prompt,
      systemInstruction: fuPrompt.systemInstruction
    });

    const turn: FollowUpTurn = {
      id: `lt-${Date.now()}-${slotKey}-${Math.random().toString(36).slice(2, 6)}`,
      question: cleanQ,
      result: res,
      createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    setLifetimeFollowUpsByPerson(prev => ({
      ...prev,
      [pid]: {
        ...(prev[pid] || {}),
        [slotKey]: [...(prev[pid]?.[slotKey] || []), turn]
      }
    }));
    setLifetimeFollowUpLoadingByPerson(prev => ({
      ...prev,
      [pid]: {
        ...(prev[pid] || {}),
        [slotKey]: false
      }
    }));
  };

  // Strict Gemini-only & Manual-Submit handler for PD 30/60/90-day Natal + Transit Overlay
  const handleRunPdWindowGeminiOverlay = async (params: {
    winKey: string;
    pdIndex: number;
    overlayEval: PdWindowTransitOverlayEvaluation;
    incidentText: string;
    userQuestion: string;
  }) => {
    const { winKey, pdIndex, overlayEval, incidentText, userQuestion } = params;
    if (pdOverlayControllersRef.current[winKey]) {
      try {
        pdOverlayControllersRef.current[winKey].abort();
      } catch {}
    }
    const controller = new AbortController();
    pdOverlayControllersRef.current[winKey] = controller;

    const promptPack = buildPdWindowTransitOverlayGeminiPrompt({
      evaluation,
      rawPlacements: rawPlacementsResolved,
      pdIndex,
      overlayEval,
      incidentText,
      userQuestion,
      aspectFilter
    });

    setPdOverlayLoadingByWindow(prev => ({ ...prev, [winKey]: true }));
    try {
      const res = await runGeminiOnlyPdTransitOverlay({
        prompt: promptPack.prompt,
        systemInstruction: promptPack.systemInstruction,
        abortSignal: controller.signal
      });
      setPdOverlayResultByWindow(prev => ({ ...prev, [winKey]: res }));
    } finally {
      if (pdOverlayControllersRef.current[winKey] === controller) {
        delete pdOverlayControllersRef.current[winKey];
      }
      setPdOverlayLoadingByWindow(prev => ({ ...prev, [winKey]: false }));
    }
  };

  const handleCancelPdWindowGeminiOverlay = (winKey: string) => {
    const ctrl = pdOverlayControllersRef.current[winKey];
    if (ctrl) {
      try {
        ctrl.abort();
      } catch {}
      delete pdOverlayControllersRef.current[winKey];
    }
    setPdOverlayLoadingByWindow(prev => ({ ...prev, [winKey]: false }));
  };

  const handleDownloadCompletePdf = () => {
    exportNatalDashaCompletePdf({
      evaluation,
      profile: bundle?.profile,
      dashaTree,
      aspectFilter,
      focusQuestion,
      reportsBySlot,
      followUpsBySlot,
      extraProviderResult,
      activeReportLevel,
      lifetimeEval,
      lifetimeReports: lifetimeReportsByPerson[evaluation.personId],
      lifetimeFollowUps: lifetimeFollowUpsByPerson[evaluation.personId],
      lifetimeQuestion
    });
    setCopiedKey('pdf-complete');
    setTimeout(() => setCopiedKey(null), 2200);
  };

  const handleDownloadSingleReportPdf = (
    levelKey: ReportLevelKey,
    providerId: DualProviderId,
    report: NatalDashaAiSynthesisResult,
    followUps: FollowUpTurn[]
  ) => {
    exportSingleNatalDashaReportPdf({
      evaluation,
      profile: bundle?.profile,
      levelKey,
      providerId,
      report,
      followUps,
      aspectFilter
    });
    setCopiedKey(`pdf-tab-${levelKey}-${providerId}`);
    setTimeout(() => setCopiedKey(null), 2200);
  };

  const renderAskCardFooter = (levelKey: ReportLevelKey, shortTitle: string) => {
    const slotKey = makeSlotKey(levelKey);
    const slotReports = reportsBySlot[slotKey] || {};
    const slotLoading = loadingBySlot[slotKey] || {};
    const hasGemini = Boolean(slotReports.gemini_pro?.success);
    const hasFable = Boolean(slotReports.claude_fable?.success);
    const isLoadingGemini = Boolean(slotLoading.gemini_pro);
    const isLoadingFable = Boolean(slotLoading.claude_fable);

    return (
      <div className="pt-2.5 mt-1 border-t border-slate-300/60 dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="font-bold text-slate-600 dark:text-slate-400">Ask This {shortTitle}:</span>
          {hasGemini && (
            <button
              onClick={() => {
                setActiveReportLevel(levelKey);
                setActiveProviderTab('gemini_pro');
                scrollToDeliveredReports();
              }}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-500/35 font-semibold hover:bg-emerald-500/25 cursor-pointer"
              title="Jump to Gemini report tab below"
            >
              <CheckCircle2 className="w-3 h-3" />
              <span>Gemini Ready</span>
            </button>
          )}
          {hasFable && (
            <button
              onClick={() => {
                setActiveReportLevel(levelKey);
                setActiveProviderTab('claude_fable');
                scrollToDeliveredReports();
              }}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-800 dark:text-purple-300 border border-purple-500/35 font-semibold hover:bg-purple-500/25 cursor-pointer"
              title="Jump to Claude Fable 5.1 report tab below"
            >
              <CheckCircle2 className="w-3 h-3" />
              <span>Fable Ready</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(isLoadingGemini || isLoadingFable) && !batchProgress?.active && (
            <button
              type="button"
              onClick={() =>
                handleCancelDashaLevel(levelKey, [
                  ...(isLoadingGemini ? (['gemini_pro'] as DualProviderId[]) : []),
                  ...(isLoadingFable ? (['claude_fable'] as DualProviderId[]) : [])
                ])
              }
              className="px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/45 text-rose-800 dark:text-rose-200 text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
              title="Cancel active LLM request"
            >
              <X className="w-3 h-3" />
              <span>Cancel</span>
            </button>
          )}

          <button
            onClick={() => handleAskDashaLevel(levelKey, ['gemini_pro'])}
            disabled={isLoadingGemini || Boolean(batchProgress?.active)}
            className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-800 dark:text-amber-300 text-[11px] font-bold flex items-center gap-1 transition cursor-pointer disabled:opacity-50"
          >
            {isLoadingGemini ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
            <span>{isLoadingGemini ? 'Gemini...' : 'Ask Gemini'}</span>
          </button>

          <button
            onClick={() => handleAskDashaLevel(levelKey, ['claude_fable'])}
            disabled={isLoadingFable || Boolean(batchProgress?.active)}
            className="px-2.5 py-1 rounded-lg bg-purple-500/15 hover:bg-purple-500/25 border border-purple-500/40 text-purple-800 dark:text-purple-300 text-[11px] font-bold flex items-center gap-1 transition cursor-pointer disabled:opacity-50"
          >
            {isLoadingFable ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
            <span>{isLoadingFable ? 'Fable...' : 'Ask Fable'}</span>
          </button>

          <button
            onClick={() => handleAskDashaLevel(levelKey, ['gemini_pro', 'claude_fable'])}
            disabled={isLoadingGemini || isLoadingFable || Boolean(batchProgress?.active)}
            className="glass-btn-primary px-2.5 py-1 rounded-lg text-slate-950 text-[11px] font-extrabold flex items-center gap-1 transition cursor-pointer disabled:opacity-50"
          >
            <ArrowDown className="w-3 h-3" />
            <span>Both</span>
          </button>

          <button
            onClick={() => handleInspectLevelPrompt(levelKey)}
            className="glass-control px-2 py-1 rounded-lg text-slate-700 dark:text-slate-300 text-[11px] font-semibold flex items-center gap-1 transition cursor-pointer"
            title="Inspect full Natal + Dasha prompt built for this level"
          >
            <Eye className="w-3 h-3 text-slate-500 dark:text-slate-400" />
            <span>Prompt</span>
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5 animate-fadeIn">
      {/* =================================================================== */}
      {/* TOP CONTROLS: PERSON PICKER (LIVE REST) + MD/AD + ZERO TRANSIT NOTE */}
      {/* =================================================================== */}
      <div className="glass-panel rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-300/60 dark:border-white/10 pb-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-700 dark:text-amber-400 shrink-0">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">
                  Natal Dasha–Bhukti Promise Studio
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/35">
                  Purely Natal &bull; Zero Transits
                </span>
                {bundle && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-500/30">
                    {bundle.restSource === 'live_rest' ? `REST Synced (${bundle.restDurationMs}ms)` : 'Local Cache'}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 max-w-3xl leading-relaxed">
                Evaluates structural natal promise using <strong className="text-slate-900 dark:text-slate-200">D1, D9, Divisional Vargas (D2–D30), SAV/BAV, Shadbala, Yogas &amp; Jaimini</strong> across <strong className="text-amber-800 dark:text-amber-300">Mahadasha &rarr; Antardasha &rarr; all 9 PDs</strong>. External Gochara delivery timing is intentionally excluded here.
              </p>
            </div>
          </div>

          <div className="flex flex-col items-end gap-2 text-right text-xs text-slate-600 dark:text-slate-400 font-mono">
            <div>
              <div>Lagna: <span className="text-amber-800 dark:text-amber-300 font-bold">{evaluation.lagnaSign}</span> (L1)</div>
              <div>Rashi: <span className="text-sky-800 dark:text-sky-300 font-bold">{evaluation.moonSign}</span> &bull; {evaluation.janmaStar}</div>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              {onOpenAskTransit && (
                <button
                  type="button"
                  onClick={() => {
                    const activePdStart = focusedPdIndex !== null
                      ? evaluation.pdWalkthrough.find(item => item.pdOption.index === focusedPdIndex)?.pdOption.startDate
                      : undefined;
                    onOpenAskTransit({
                      mdLord: evaluation.selectedMd.cleanMdLord,
                      adLord: evaluation.selectedAd.cleanAdLord,
                      pdStartDate: activePdStart
                    });
                  }}
                  className="glass-control px-3 py-1.5 rounded-lg text-amber-800 dark:text-amber-300 text-xs font-sans font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
                  title="Open Ask About Transit for this MD / AD / PD period"
                >
                  <Orbit className="w-3.5 h-3.5" />
                  <span>Ask About Transit</span>
                </button>
              )}
              <button
                onClick={handleDownloadCompletePdf}
                className="px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/45 text-emerald-800 dark:text-emerald-300 text-xs font-sans font-bold flex items-center gap-1.5 transition cursor-pointer shadow-sm whitespace-nowrap shrink-0"
                title="Download complete Natal Dasha PDF including deterministic scores, all AI predictions, and all follow-up Q&As"
              >
                {copiedKey === 'pdf-complete' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-300" />
                ) : (
                  <FileDown className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-300" />
                )}
                <span>{copiedKey === 'pdf-complete' ? 'PDF Saved' : 'Download Full PDF'}</span>
              </button>
            </div>
          </div>
        </div>

        {personLoadError && (
          <div className="flex items-center gap-2 text-xs text-amber-800 dark:text-amber-300 bg-amber-500/10 border border-amber-500/35 rounded-xl px-3 py-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{personLoadError}</span>
          </div>
        )}

        {/* 3-Column Selector Row: Person ID (REST), Mahadasha (MD), Antardasha (AD) */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {/* Person ID Dropdown */}
          {/* === [ADDON: NATAL_V1_START] === */}
          <div className="glass-subpanel rounded-xl p-3 space-y-2">
            <label className="flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
              <span className="flex items-center gap-1.5 min-w-0">
                <User className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                <span className="truncate">Person ID (Live REST Query)</span>
              </span>
              <span className="flex items-center gap-2 shrink-0">
                {isLoadingPerson && <span className="text-amber-700 dark:text-amber-400 font-mono animate-pulse">Fetching...</span>}
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDeletePersonId(null);
                    if (isEditingPersonLabel) {
                      setIsEditingPersonLabel(false);
                    } else {
                      setPersonLabelDraft(symbolicLabels[selectedPersonId] || '');
                      setIsEditingPersonLabel(true);
                    }
                  }}
                  className="inline-flex items-center gap-1 text-[10px] font-sans normal-case font-semibold text-amber-800 dark:text-amber-300 hover:underline cursor-pointer"
                  title="Mark or rename symbolic label for this ID (app-only, never sent to LLM)"
                >
                  <Tag className="w-3 h-3" />
                  <span>{symbolicLabels[selectedPersonId] ? 'Edit Label' : 'Add Label'}</span>
                </button>
                <button
                  type="button"
                  disabled={selectedPersonId === '001ME' || isDeletingPerson}
                  onClick={() => {
                    setIsEditingPersonLabel(false);
                    setConfirmDeletePersonId(
                      confirmDeletePersonId === selectedPersonId ? null : selectedPersonId
                    );
                  }}
                  className={`inline-flex items-center gap-1 text-[10px] font-sans normal-case font-semibold transition ${
                    selectedPersonId === '001ME'
                      ? 'text-slate-400 dark:text-slate-600 cursor-not-allowed'
                      : 'text-red-700 dark:text-red-300 hover:underline cursor-pointer'
                  }`}
                  title={
                    selectedPersonId === '001ME'
                      ? 'Baseline profile 001ME is built-in and cannot be deleted'
                      : `Delete profile ${selectedPersonId} and its saved reports`
                  }
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Delete</span>
                </button>
              </span>
            </label>
            <select
              value={selectedPersonId}
              onChange={(e) => {
                setIsEditingPersonLabel(false);
                handlePersonDropdownChange(e.target.value);
              }}
              className="glass-control w-full rounded-lg px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-white font-semibold focus:outline-none focus:border-amber-400 cursor-pointer"
            >
              {personsList.map(p => {
                const pid = p.id || p.person_id || '';
                const symLabel = symbolicLabels[pid] || p.label;
                const displayLabel =
                  symLabel ||
                  (pid.startsWith('NV1-') ? 'Natal v1 · PII-Free' : (p.person_name || pid));
                const lagnaShort = p.birth_lagna ? p.birth_lagna.split(' ')[0] : '';
                const rashiShort = p.birth_rashi ? p.birth_rashi.split(' ')[0] : '';
                const chartSuffix = lagnaShort && rashiShort ? ` (${lagnaShort} / ${rashiShort})` : '';
                return (
                  <option key={pid} value={pid} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                    {pid} — {displayLabel}{chartSuffix}
                  </option>
                );
              })}
            </select>
            {confirmDeletePersonId === selectedPersonId && selectedPersonId !== '001ME' && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg bg-red-500/10 border border-red-500/35 px-2.5 py-2 text-xs">
                <span className="text-red-800 dark:text-red-200 font-medium">
                  Delete <strong className="font-mono">{selectedPersonId}</strong>
                  {symbolicLabels[selectedPersonId] ? ` (${symbolicLabels[selectedPersonId]})` : ''}? Removes chart &amp; saved reports.
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={isDeletingPerson}
                    onClick={() => handleConfirmDeletePerson(selectedPersonId)}
                    className="px-2.5 py-1 rounded bg-red-600 hover:bg-red-700 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    {isDeletingPerson ? 'Deleting...' : 'Confirm Delete'}
                  </button>
                  <button
                    type="button"
                    disabled={isDeletingPerson}
                    onClick={() => setConfirmDeletePersonId(null)}
                    className="px-2.5 py-1 rounded glass-control text-slate-700 dark:text-slate-300 text-[11px] font-medium cursor-pointer whitespace-nowrap"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
            {isEditingPersonLabel && (
              <div className="flex items-center gap-1.5 pt-0.5">
                <input
                  type="text"
                  value={personLabelDraft}
                  onChange={e => setPersonLabelDraft(e.target.value)}
                  onKeyDown={async e => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      const updated = await saveSymbolicLabel(selectedPersonId, personLabelDraft);
                      setSymbolicLabels(updated);
                      setIsEditingPersonLabel(false);
                    } else if (e.key === 'Escape') {
                      setIsEditingPersonLabel(false);
                    }
                  }}
                  placeholder={`Symbolic label for ${selectedPersonId} (app-only)`}
                  className="glass-control flex-1 min-w-0 rounded-md px-2.5 py-1 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-400"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={async () => {
                    const updated = await saveSymbolicLabel(selectedPersonId, personLabelDraft);
                    setSymbolicLabels(updated);
                    setIsEditingPersonLabel(false);
                  }}
                  className="glass-btn-primary p-1.5 rounded-md text-slate-950 cursor-pointer"
                  title="Save label"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsEditingPersonLabel(false)}
                  className="glass-control p-1.5 rounded-md text-slate-700 dark:text-slate-300 cursor-pointer"
                  title="Cancel"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
          {/* === [ADDON: NATAL_V1_END] === */}

          {/* Mahadasha (MD) Picker */}
          <div className="glass-subpanel rounded-xl p-3">
            <label className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
              <span className="flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                <span>Mahadasha (MD)</span>
              </span>
              <span className="text-[10px] font-mono text-slate-500">9 Cycles</span>
            </label>
            <select
              value={evaluation.selectedMd.index - 1}
              onChange={(e) => {
                setSelectedMdIndex(Number(e.target.value));
                setSelectedAdIndex(0);
                setFocusedPdIndex(null);
              }}
              className="glass-control w-full rounded-lg px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-white font-semibold focus:outline-none focus:border-amber-400 cursor-pointer"
            >
              {dashaTree.map((md, idx) => {
                const isNow = md.startDate <= todayIso && md.endDate >= todayIso;
                return (
                  <option key={`${md.cleanMdLord}-${idx}`} value={idx} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                    {md.cleanMdLord} MD ({md.startDate} to {md.endDate}){isNow ? ' ★ Active' : ''}
                  </option>
                );
              })}
            </select>
          </div>

          {/* Antardasha (AD) Picker */}
          <div className="glass-subpanel rounded-xl p-3">
            <label className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
              <span className="flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-cyan-700 dark:text-cyan-400" />
                <span>Antardasha (AD) inside {evaluation.selectedMd.cleanMdLord}</span>
              </span>
              <span className="text-[10px] font-mono text-slate-500">{evaluation.selectedMd.antardashas.length} ADs</span>
            </label>
            <select
              value={evaluation.selectedAd.index - 1}
              onChange={(e) => {
                setSelectedAdIndex(Number(e.target.value));
                setFocusedPdIndex(null);
              }}
              className="glass-control w-full rounded-lg px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-white font-semibold focus:outline-none focus:border-cyan-400 cursor-pointer"
            >
              {evaluation.selectedMd.antardashas.map((ad, idx) => {
                const isNow = ad.startDate <= todayIso && ad.endDate >= todayIso;
                return (
                  <option key={`${ad.cleanAdLord}-${idx}`} value={idx} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                    {evaluation.selectedMd.cleanMdLord}–{ad.cleanAdLord} AD ({ad.startDate} to {ad.endDate}){isNow ? ' ★ Active' : ''}
                  </option>
                );
              })}
            </select>
          </div>
        </div>

        {/* 6-Aspect Filter Pills + Dual View Selector */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mr-1">Life Aspects:</span>
            <button
              onClick={() => setAspectFilter('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                aspectFilter === 'all'
                  ? 'glass-btn-primary text-slate-950 shadow'
                  : 'glass-control text-slate-700 dark:text-slate-300'
              }`}
            >
              All 6 Aspects
            </button>
            {NATAL_ASPECT_ORDER.map(id => (
              <button
                key={id}
                onClick={() => setAspectFilter(id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
                  aspectFilter === id
                    ? 'glass-btn-primary text-slate-950 shadow'
                    : 'glass-control text-slate-700 dark:text-slate-300'
                }`}
              >
                {ASPECT_ICONS[id]}
                <span>{NATAL_ASPECT_SPECS[id].shortLabel}</span>
              </button>
            ))}
          </div>

          <div className="glass-segmented flex items-center gap-1 p-1 rounded-xl text-[11px]">
            <button
              onClick={() => setViewDisplayMode('both')}
              className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer ${
                viewDisplayMode === 'both' ? 'glass-btn-primary text-slate-950' : 'text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              Both Views (Scores + AI Reports)
            </button>
            <button
              onClick={() => setViewDisplayMode('scores_only')}
              className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer ${
                viewDisplayMode === 'scores_only' ? 'glass-btn-primary text-slate-950' : 'text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              Deterministic Scores
            </button>
            <button
              onClick={() => setViewDisplayMode('reports_only')}
              className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer ${
                viewDisplayMode === 'reports_only' ? 'glass-btn-primary text-slate-950' : 'text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              AI Reports View
            </button>
          </div>
        </div>
      </div>

      {/* =================================================================== */}
      {/* VIEW 1: DETERMINISTIC NATAL PROMISE SCORES (MD, AD & ALL 9 PDs)     */}
      {/* =================================================================== */}
      {viewDisplayMode !== 'reports_only' && (
        <>
          {/* SECTION 1: MD + AD SUMMARY & SAMBANDHA ACROSS ALL 6 ASPECTS */}
          <div className="glass-panel rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <span>
                {evaluation.selectedMd.cleanMdLord} Mahadasha &rarr; {evaluation.selectedAd.cleanAdLord} Antardasha Promise
              </span>
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
              MD: {evaluation.selectedMd.startDate} to {evaluation.selectedMd.endDate} &bull; AD: {evaluation.selectedAd.startDate} to {evaluation.selectedAd.endDate} ({evaluation.selectedAd.totalDays} days)
            </p>
          </div>
          <span className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${
            evaluation.mdAdSambandha.patternTone === 'Testing-6/8' || evaluation.mdAdSambandha.patternTone === 'Friction-2/12'
              ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/40'
              : 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/40'
          }`}>
            MD–AD Axis: {evaluation.mdAdSambandha.patternLabel}
          </span>
        </div>

        {/* MD Lord, MD-AD Sambandha, AD Lord Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          {/* MD Dossier */}
          <div className="glass-subpanel rounded-xl p-3.5 flex flex-col justify-between gap-2">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">Mahadasha Lord (MD)</span>
                <span className="text-[11px] font-mono text-slate-600 dark:text-slate-400">{evaluation.mdSummary.functionalNature}</span>
              </div>
              <div className="text-sm font-extrabold text-slate-900 dark:text-white">
                {evaluation.mdSummary.planet} in {evaluation.mdSummary.signName} (L{evaluation.mdSummary.hLagna} / M{evaluation.mdSummary.hMoon})
              </div>
              <div className="text-xs text-slate-700 dark:text-slate-300 space-y-0.5">
                <div>
                  Owns: <strong className="text-slate-900 dark:text-slate-100">{evaluation.mdSummary.ownedHousesL.length ? `L${evaluation.mdSummary.ownedHousesL.join(' & L')}` : 'Nodal Axis'}</strong>
                  {' '}&bull; Dignity: <strong className="text-amber-800 dark:text-amber-300">{evaluation.mdSummary.dignity || 'Neutral'}{evaluation.mdSummary.hasNeechaBhanga ? ' (Neecha Bhanga)' : ''}{evaluation.mdSummary.isCombust ? ' (Combust)' : ''}{evaluation.mdSummary.isRetro ? ' [R]' : ''}</strong>
                </div>
                <div className="tabular-nums">
                  D9 Navamsa: <strong className="text-sky-800 dark:text-sky-300">H{evaluation.mdSummary.d9House} {evaluation.mdSummary.d9Sign}</strong>
                  {evaluation.mdSummary.isVargottama && <span className="ml-1 text-emerald-700 dark:text-emerald-300 font-bold">(Vargottama)</span>}
                  {' '}&bull; SAV Seat: <strong className="text-slate-900 dark:text-slate-100">{evaluation.mdSummary.savAtSeat}</strong>
                  {evaluation.mdSummary.shadbalaStatus && <span> &bull; Shadbala: <strong className="text-emerald-700 dark:text-emerald-300">{evaluation.mdSummary.shadbalaStatus}</strong></span>}
                </div>
              </div>
            </div>
            {renderAskCardFooter('md', `${evaluation.selectedMd.cleanMdLord} MD`)}
          </div>

          {/* MD-AD Sambandha Bridge */}
          <div className="glass-subpanel rounded-xl p-3.5 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-purple-700 dark:text-purple-300">MD–AD Mutual Sambandha</span>
              <span className="text-[11px] font-mono text-slate-600 dark:text-slate-400">{evaluation.mdAdSambandha.friendshipLabel}</span>
            </div>
            <div className="text-sm font-bold text-slate-900 dark:text-white">
              {evaluation.mdSummary.planet} &harr; {evaluation.adSummary.planet} ({evaluation.mdAdSambandha.houseDistanceD1}th House Axis)
            </div>
            <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              {evaluation.mdAdSambandha.mutualConnection}. {evaluation.adExecutiveSummary}
            </p>
          </div>

          {/* AD Dossier */}
          <div className="glass-subpanel rounded-xl p-3.5 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-700 dark:text-cyan-400">Antardasha Lord (AD)</span>
              <span className="text-[11px] font-mono text-slate-600 dark:text-slate-400">{evaluation.adSummary.functionalNature}</span>
            </div>
            <div className="text-sm font-extrabold text-slate-900 dark:text-white">
              {evaluation.adSummary.planet} in {evaluation.adSummary.signName} (L{evaluation.adSummary.hLagna} / M{evaluation.adSummary.hMoon})
            </div>
            <div className="text-xs text-slate-700 dark:text-slate-300 space-y-0.5">
              <div>
                Owns: <strong className="text-slate-900 dark:text-slate-100">{evaluation.adSummary.ownedHousesL.length ? `L${evaluation.adSummary.ownedHousesL.join(' & L')}` : 'Nodal Axis'}</strong>
                {' '}&bull; Dignity: <strong className="text-cyan-800 dark:text-cyan-300">{evaluation.adSummary.dignity || 'Neutral'}{evaluation.adSummary.hasNeechaBhanga ? ' (Neecha Bhanga)' : ''}{evaluation.adSummary.isCombust ? ' (Combust)' : ''}{evaluation.adSummary.isRetro ? ' [R]' : ''}</strong>
              </div>
              <div className="tabular-nums">
                D9 Navamsa: <strong className="text-sky-800 dark:text-sky-300">H{evaluation.adSummary.d9House} {evaluation.adSummary.d9Sign}</strong>
                {evaluation.adSummary.isVargottama && <span className="ml-1 text-emerald-700 dark:text-emerald-300 font-bold">(Vargottama)</span>}
                {' '}&bull; SAV Seat: <strong className="text-slate-900 dark:text-slate-100">{evaluation.adSummary.savAtSeat}</strong>
                {evaluation.adSummary.shadbalaStatus && <span> &bull; Shadbala: <strong className="text-emerald-700 dark:text-emerald-300">{evaluation.adSummary.shadbalaStatus}</strong></span>}
              </div>
            </div>
          </div>
        </div>

        {/* AD Summary Grid Across All 6 Aspects */}
        <div>
          <div className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-2.5">
            Antardasha Summary Across All {visibleAspectIds.length} Life Aspect{visibleAspectIds.length > 1 ? 's' : ''} (MD Baseline &rarr; AD Output)
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {visibleAspectIds.map(id => {
              const adEval = evaluation.adAspects[id];
              const mdEval = evaluation.mdAspects[id];
              const baseEval = evaluation.baselineAspects[id];
              return (
                <div key={id} className="glass-subpanel rounded-xl p-3.5 flex flex-col justify-between gap-2">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
                        <span className="text-amber-600 dark:text-amber-400">{ASPECT_ICONS[id]}</span>
                        <span>{NATAL_ASPECT_SPECS[id].label}</span>
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold border tabular-nums ${toneBadgeClasses(adEval.tone)}`}>
                        {adEval.score}% &bull; {adEval.tone}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-amber-800 dark:text-amber-200 mb-1">{adEval.verdict}</div>
                    <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">{adEval.rationale}</p>
                  </div>
                  <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400 border-t border-slate-300/60 dark:border-slate-800/80 pt-2">
                    <span>Natal Base: {baseEval.score}%</span>
                    <span>{evaluation.selectedMd.cleanMdLord} MD: {mdEval.score}%</span>
                    <span className="text-cyan-800 dark:text-cyan-300 font-bold">{evaluation.selectedAd.cleanAdLord} AD: {adEval.score}%</span>
                  </div>
                </div>
              );
            })}
          </div>
          {renderAskCardFooter('ad', `${evaluation.selectedMd.cleanMdLord}–${evaluation.selectedAd.cleanAdLord} Antardasha`)}
        </div>
      </div>

      {/* =================================================================== */}
      {/* SECTION 2: ALL 9 PRATYANTARDASHAS (PD 1-9) SEQUENTIAL WALKTHROUGH   */}
      {/* =================================================================== */}
      <div className="glass-panel rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Clock className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
              <span>
                All {evaluation.pdWalkthrough.length} Pratyantardashas (PD) Sequential Walkthrough — {evaluation.selectedMd.cleanMdLord}–{evaluation.selectedAd.cleanAdLord}
              </span>
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              Chronological step-by-step natal progression showing how each PD steers Career, Finance, Love, Family, Health, and Litigations.
            </p>
          </div>

          <div className="flex items-center gap-1 glass-segmented p-0.5 rounded-lg text-xs">
            <button
              onClick={() => setPdDisplayMode('cards')}
              className={`px-2.5 py-1 rounded-md font-bold transition cursor-pointer ${
                pdDisplayMode === 'cards' ? 'glass-btn-primary text-slate-950' : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              Sequential Cards
            </button>
            <button
              onClick={() => setPdDisplayMode('matrix')}
              className={`px-2.5 py-1 rounded-md font-bold transition cursor-pointer ${
                pdDisplayMode === 'matrix' ? 'glass-btn-primary text-slate-950' : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              6-Aspect Matrix
            </button>
          </div>
        </div>

        {/* Clickable PD Stepper Ribbon */}
        <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-9 gap-2">
          {evaluation.pdWalkthrough.map(item => {
            const isNow = item.pdOption.startDate <= todayIso && item.pdOption.endDate >= todayIso;
            const isSelected = focusedPdIndex === item.pdOption.index;
            return (
              <button
                key={item.pdOption.index}
                onClick={() => setFocusedPdIndex(isSelected ? null : item.pdOption.index)}
                className={`text-left p-2 rounded-xl border transition cursor-pointer ${
                  isSelected
                    ? 'bg-amber-500/20 border-amber-500 dark:border-amber-400 ring-1 ring-amber-400/50 shadow-sm'
                    : isNow
                    ? 'bg-emerald-500/12 border-emerald-500/50 hover:border-emerald-400'
                    : 'glass-control hover:brightness-105'
                }`}
              >
                <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-600 dark:text-slate-400">
                  <span>PD #{item.pdOption.index}</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">{item.overallScore}%</span>
                </div>
                <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate mt-0.5">{item.pdSummary.planet}</div>
                <div className="text-[10px] font-mono tabular-nums text-slate-600 dark:text-slate-400 truncate">{item.pdOption.startDate}</div>
                <div className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">{item.pdOption.totalDays}d{isNow ? ' • NOW' : ''}</div>
              </button>
            );
          })}
        </div>

        {pdDisplayMode === 'matrix' ? (
          <div className="overflow-x-auto glass-table-wrap rounded-xl">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="glass-thead text-slate-800 dark:text-slate-200">
                <tr>
                  <th className="px-3 py-2.5 font-bold">PD # / Lord</th>
                  <th className="px-3 py-2.5 font-bold whitespace-nowrap">Date Span</th>
                  <th className="px-3 py-2.5 font-bold">D1 / D9 &amp; Link</th>
                  {visibleAspectIds.map(id => (
                    <th key={id} className="px-3 py-2.5 font-bold whitespace-nowrap">{NATAL_ASPECT_SPECS[id].shortLabel}</th>
                  ))}
                  <th className="px-3 py-2.5 font-bold whitespace-nowrap">Ask AI</th>
                </tr>
              </thead>
              <tbody className="glass-tbody">
                {evaluation.pdWalkthrough.map(item => {
                  const isNow = item.pdOption.startDate <= todayIso && item.pdOption.endDate >= todayIso;
                  const pdKey: ReportLevelKey = `pd-${item.pdOption.index}`;
                  const slot = reportsBySlot[makeSlotKey(pdKey)] || {};
                  const loadingSlot = loadingBySlot[makeSlotKey(pdKey)] || {};
                  return (
                    <tr key={item.pdOption.index} className={isNow ? 'bg-emerald-500/10' : ''}>
                      <td className="px-3 py-2.5 font-bold text-slate-900 dark:text-white whitespace-nowrap">
                        #{item.pdOption.index} {item.pdSummary.planet}
                        <div className="text-[10px] font-mono tabular-nums text-slate-600 dark:text-slate-400">{item.pdOption.totalDays} days {isNow ? '• ACTIVE' : ''}</div>
                      </td>
                      <td className="px-3 py-2.5 font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        <div>{item.pdOption.startDate}</div>
                        <div className="text-slate-500 dark:text-slate-400">to {item.pdOption.endDate}</div>
                      </td>
                      <td className="px-3 py-2.5 text-slate-700 dark:text-slate-300 min-w-[200px]">
                        <div>L{item.pdSummary.hLagna}/M{item.pdSummary.hMoon} ({item.pdSummary.dignity || 'Neutral'}), D9 H{item.pdSummary.d9House}</div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-400">AD Link: {item.linkToAd.patternLabel}</div>
                      </td>
                      {visibleAspectIds.map(id => {
                        const ev = item.aspectEvaluations[id];
                        return (
                          <td key={id} className="px-3 py-2.5 align-top min-w-[140px]">
                            <span className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-bold border mb-1 tabular-nums ${toneBadgeClasses(ev.tone)}`}>
                              {ev.score}% {ev.tone}
                            </span>
                            <div className="text-[11px] text-slate-700 dark:text-slate-300 leading-snug">{ev.verdict}</div>
                          </td>
                        );
                      })}
                      <td className="px-3 py-2.5 align-top whitespace-nowrap">
                        <div className="flex flex-col gap-1">
                          <button
                            onClick={() => handleAskDashaLevel(pdKey, ['gemini_pro'])}
                            disabled={Boolean(loadingSlot.gemini_pro) || Boolean(batchProgress?.active)}
                            className="px-2 py-1 rounded bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-800 dark:text-amber-300 text-[10px] font-bold cursor-pointer disabled:opacity-50"
                          >
                            {loadingSlot.gemini_pro ? 'Gemini...' : slot.gemini_pro?.success ? 'Gemini ✓' : 'Gemini'}
                          </button>
                          <button
                            onClick={() => handleAskDashaLevel(pdKey, ['claude_fable'])}
                            disabled={Boolean(loadingSlot.claude_fable) || Boolean(batchProgress?.active)}
                            className="px-2 py-1 rounded bg-purple-500/15 hover:bg-purple-500/25 border border-purple-500/40 text-purple-800 dark:text-purple-300 text-[10px] font-bold cursor-pointer disabled:opacity-50"
                          >
                            {loadingSlot.claude_fable ? 'Fable...' : slot.claude_fable?.success ? 'Fable ✓' : 'Fable'}
                          </button>
                          <button
                            onClick={() => handleAskDashaLevel(pdKey, ['gemini_pro', 'claude_fable'])}
                            disabled={Boolean(loadingSlot.gemini_pro) || Boolean(loadingSlot.claude_fable) || Boolean(batchProgress?.active)}
                            className="px-2 py-1 rounded glass-btn-primary text-slate-950 text-[10px] font-extrabold cursor-pointer disabled:opacity-50"
                          >
                            Both
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="space-y-3">
            {evaluation.pdWalkthrough
              .filter(item => focusedPdIndex === null || item.pdOption.index === focusedPdIndex)
              .map(item => {
                const isNow = item.pdOption.startDate <= todayIso && item.pdOption.endDate >= todayIso;
                const p = item.pdSummary;
                return (
                  <div
                    key={item.pdOption.index}
                    className={`glass-subpanel rounded-xl p-4 space-y-3 ${
                      isNow ? 'ring-1 ring-emerald-500/50 border-emerald-500/45' : ''
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-300/60 dark:border-slate-800/80 pb-2.5">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2 py-0.5 rounded glass-control text-amber-800 dark:text-amber-300 text-xs font-mono font-bold tabular-nums">
                            PD #{item.pdOption.index}
                          </span>
                          <span className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                            {p.planet} Pratyantardasha
                          </span>
                          <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
                            {item.pdOption.startDate} &rarr; {item.pdOption.endDate} ({item.pdOption.totalDays} days)
                          </span>
                          {isNow && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border border-emerald-500/40">
                              Active Now
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-700 dark:text-slate-300 mt-1 leading-relaxed">{item.headlineSummary}</p>
                      </div>
                      <span className={`px-2.5 py-1 rounded-lg text-xs font-bold border tabular-nums ${pdOverallBadgeClasses(item.overallTone)}`}>
                        {item.overallScore}% &bull; {item.overallTone}
                      </span>
                    </div>

                    {/* PD D1/D9/Varga + Sambandha Bar */}
                    <div className="flex flex-wrap gap-2 text-[11px] text-slate-700 dark:text-slate-300">
                      <span className="px-2 py-1 rounded-lg glass-control">
                        D1 Seat: <strong className="text-slate-900 dark:text-white">L{p.hLagna}/M{p.hMoon} {p.signName}</strong> ({p.dignity || 'Neutral'}{p.hasNeechaBhanga ? '+NB' : ''}{p.isCombust ? ', Combust' : ''})
                      </span>
                      <span className="px-2 py-1 rounded-lg glass-control">
                        Link to AD ({evaluation.adSummary.planet}): <strong className="text-cyan-800 dark:text-cyan-300">{item.linkToAd.patternLabel}</strong>
                      </span>
                      <span className="px-2 py-1 rounded-lg glass-control">
                        Link to MD ({evaluation.mdSummary.planet}): <strong className="text-amber-800 dark:text-amber-300">{item.linkToMd.patternLabel}</strong>
                      </span>
                      <span className="px-2 py-1 rounded-lg glass-control">
                        Vargas: <strong className="text-slate-900 dark:text-slate-100">{item.vargaHighlights.slice(0, 4).join(' • ')}</strong>
                      </span>
                    </div>

                    {item.pdOption.savedNote && (
                      <div className="bg-amber-500/12 border border-amber-500/35 rounded-lg px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
                        <strong>Recorded PD Note{item.pdOption.savedRating !== null ? ` (Rating ${item.pdOption.savedRating}/10)` : ''}:</strong>{' '}
                        {item.pdOption.savedNote}
                      </div>
                    )}

                    {/* PD Card Internal Mode Switcher: Tab 1 (Static Natal) vs Tab 2 (30/60/90-Day Transit Overlay) */}
                    {(() => {
                      const pdSlotKey = makeSlotKey(`pd-${item.pdOption.index}`);
                      const activePdTab = pdCardTabBySlot[pdSlotKey] || 'natal_overview';
                      const splitPlan = buildPdSplitPlan(item.pdOption.startDate, item.pdOption.endDate);
                      const chosenWindowIdx = pdActiveWindowBySlot[pdSlotKey] || 1;
                      const activeSplit =
                        splitPlan.windows.find(w => w.windowIndex === chosenWindowIdx) || splitPlan.windows[0];

                      const overlayEval =
                        activePdTab === 'transit_overlay'
                          ? evaluatePdSplitTransitOverlay({
                              evaluation,
                              pdItem: item,
                              split: activeSplit,
                              plan: splitPlan,
                              rawPlacements: rawPlacementsResolved
                            })
                          : null;

                      const winKey = `${pdSlotKey}|w-${activeSplit.windowIndex}`;
                      const incidentVal = pdIncidentByWindow[winKey] || '';
                      const overlayQuestionVal = pdOverlayQuestionByWindow[winKey] || '';
                      const overlayRes = pdOverlayResultByWindow[winKey];
                      const isOverlayLoading = Boolean(pdOverlayLoadingByWindow[winKey]);
                      const isPromptExpanded = Boolean(pdOverlayPromptOpenByWindow[winKey]);

                      const inspectableGeminiPrompt =
                        activePdTab === 'transit_overlay' && overlayEval && isPromptExpanded
                          ? buildPdWindowTransitOverlayGeminiPrompt({
                              evaluation,
                              rawPlacements: rawPlacementsResolved,
                              pdIndex: item.pdOption.index,
                              overlayEval,
                              incidentText: incidentVal,
                              userQuestion: overlayQuestionVal,
                              aspectFilter
                            })
                          : null;

                      return (
                        <div className="space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2 glass-segmented rounded-xl p-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setPdCardTabBySlot(prev => ({ ...prev, [pdSlotKey]: 'natal_overview' }))
                                }
                                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                                  activePdTab === 'natal_overview'
                                    ? 'glass-btn-primary text-slate-950 shadow'
                                    : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                                }`}
                              >
                                Natal PD Overview (Static)
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setPdCardTabBySlot(prev => ({ ...prev, [pdSlotKey]: 'transit_overlay' }))
                                }
                                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
                                  activePdTab === 'transit_overlay'
                                    ? 'bg-cyan-500 text-slate-950 shadow'
                                    : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                                }`}
                              >
                                <Clock className="w-3.5 h-3.5" />
                                <span>
                                  Timeline Walkthrough (Natal + Transit · {splitPlan.windows.length}{' '}
                                  {splitPlan.windows.length === 1 ? 'Window' : 'Splits'})
                                </span>
                              </button>
                            </div>
                            <span className="text-[10px] font-mono tabular-nums text-slate-600 dark:text-slate-400 px-2">
                              {splitPlan.windows.map(w => w.shortLabel).join('  |  ')}
                              {splitPlan.wasCappedAtSixMonths ? '  • Capped @ 6m (180d)' : ''}
                            </span>
                          </div>

                          {activePdTab === 'natal_overview' ? (
                            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
                              {visibleAspectIds.map(id => {
                                const ev = item.aspectEvaluations[id];
                                return (
                                  <div key={id} className="glass-control rounded-lg p-2.5">
                                    <div className="flex items-center justify-between gap-2 mb-1">
                                      <span className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                                        <span className="text-amber-600 dark:text-amber-400">{ASPECT_ICONS[id]}</span>
                                        <span>{NATAL_ASPECT_SPECS[id].shortLabel}</span>
                                      </span>
                                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold border tabular-nums ${toneBadgeClasses(ev.tone)}`}>
                                        {ev.score}% {ev.tone}
                                      </span>
                                    </div>
                                    <div className="text-[11px] font-semibold text-slate-800 dark:text-slate-200">{ev.verdict}</div>
                                    <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 leading-snug">{ev.rationale}</div>
                                  </div>
                                );
                              })}
                            </div>
                          ) : overlayEval ? (
                            <div className="glass-panel border border-cyan-500/35 rounded-xl p-3.5 space-y-3.5">
                              {/* Window 1 / Window 2 Sub-Tabs + Cutoff Info */}
                              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-300/60 dark:border-slate-800 pb-2.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {splitPlan.windows.map(w => {
                                    const isWinSelected = activeSplit.windowIndex === w.windowIndex;
                                    const wKeyCheck = `${pdSlotKey}|w-${w.windowIndex}`;
                                    const hasGeminiRes = Boolean(pdOverlayResultByWindow[wKeyCheck]?.success);
                                    return (
                                      <button
                                        key={w.windowIndex}
                                        type="button"
                                        onClick={() =>
                                          setPdActiveWindowBySlot(prev => ({
                                            ...prev,
                                            [pdSlotKey]: w.windowIndex
                                          }))
                                        }
                                        className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer flex items-center gap-1.5 ${
                                          isWinSelected
                                            ? 'bg-cyan-500/20 border-cyan-500 dark:border-cyan-400 text-cyan-900 dark:text-cyan-200 ring-1 ring-cyan-400/40'
                                            : 'glass-control text-slate-700 dark:text-slate-300 hover:brightness-105'
                                        }`}
                                      >
                                        <span>{w.label}</span>
                                        <span className="text-[10px] font-mono tabular-nums opacity-80">
                                          ({w.startDate}..{w.endDate})
                                        </span>
                                        {hasGeminiRes && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />}
                                      </button>
                                    );
                                  })}
                                </div>

                                <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono tabular-nums">
                                  <span className="px-2 py-0.5 rounded glass-control text-slate-700 dark:text-slate-300">
                                    Natal: <strong className="text-slate-900 dark:text-white">{overlayEval.overallNatalScore}%</strong>
                                  </span>
                                  <span className="text-slate-500">+</span>
                                  <span
                                    className={`px-2 py-0.5 rounded border font-bold ${
                                      overlayEval.overallTransitDelta >= 0
                                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-800 dark:text-emerald-300'
                                        : 'bg-rose-500/15 border-rose-500/40 text-rose-800 dark:text-rose-300'
                                    }`}
                                  >
                                    Transit {overlayEval.overallTransitDelta >= 0 ? `+${overlayEval.overallTransitDelta}%` : `${overlayEval.overallTransitDelta}%`}
                                  </span>
                                  <span className="text-slate-500">=</span>
                                  <span className="px-2.5 py-0.5 rounded bg-cyan-500/20 border border-cyan-500/50 text-cyan-900 dark:text-cyan-200 font-extrabold">
                                    Combined {overlayEval.overallCombinedScore}%
                                  </span>
                                </div>
                              </div>

                              {splitPlan.wasCappedAtSixMonths && (
                                <div className="text-[11px] text-amber-900 dark:text-amber-200 bg-amber-500/12 border border-amber-500/35 rounded-lg px-3 py-1.5">
                                  <strong>6-Month Cutoff Applied:</strong> This PD lasts {splitPlan.pdOriginalTotalDays}d ({splitPlan.pdStartDate} to {splitPlan.pdOriginalEndDate}). Per 6-month limit, only the first 180 days ({splitPlan.pdStartDate} to {splitPlan.effectiveEndDate}) are split and evaluated; {splitPlan.discardedDaysAfterSixMonths} days beyond Month 6 are discarded.
                                </div>
                              )}

                              {/* 6-Aspect Deterministic Natal vs. Transit Overlay Grid */}
                              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
                                {visibleAspectIds.map(id => {
                                  const ov = overlayEval.aspectOverlays[id];
                                  return (
                                    <div key={id} className="glass-subpanel rounded-lg p-2.5 space-y-1">
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                                          <span className="text-cyan-600 dark:text-cyan-400">{ASPECT_ICONS[id]}</span>
                                          <span>{NATAL_ASPECT_SPECS[id].shortLabel}</span>
                                        </span>
                                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold border tabular-nums ${toneBadgeClasses(ov.combinedTone)}`}>
                                          {ov.combinedScore}% Combined
                                        </span>
                                      </div>
                                      <div className="flex items-center gap-2 text-[10px] font-mono tabular-nums text-slate-600 dark:text-slate-400">
                                        <span>Natal: {ov.natalScore}%</span>
                                        <span>|</span>
                                        <span className={ov.transitDelta >= 0 ? 'text-emerald-700 dark:text-emerald-300 font-bold' : 'text-rose-700 dark:text-rose-300 font-bold'}>
                                          Transit: {ov.transitDelta >= 0 ? `+${ov.transitDelta}%` : `${ov.transitDelta}%`}
                                        </span>
                                        <span>|</span>
                                        <span>{ov.combinedTone}</span>
                                      </div>
                                      <div className="text-[11px] text-slate-700 dark:text-slate-300 leading-snug">
                                        {ov.transitDrivers.slice(0, 2).join(' • ')}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>

                              {/* Compact Gochara Snapshot & Key Triggers Strip */}
                              <div className="glass-subpanel rounded-lg p-2.5 space-y-1.5 text-[11px]">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="font-bold text-cyan-700 dark:text-cyan-300 uppercase tracking-wider text-[10px]">
                                    Deterministic Gochara Transits ({activeSplit.startDate} &rarr; {activeSplit.endDate})
                                  </span>
                                  {overlayEval.doubleTransitHousesL.length > 0 && (
                                    <span className="text-[10px] font-mono tabular-nums text-amber-800 dark:text-amber-300 font-bold">
                                      Double Transit (Jup+Sat): L{overlayEval.doubleTransitHousesL.join(', L')}
                                    </span>
                                  )}
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                  {overlayEval.grahaSnapshots
                                    .filter(g => g.graha !== 'Moon')
                                    .map(g => (
                                      <span
                                        key={g.graha}
                                        className={`px-2 py-0.5 rounded border text-[10px] font-mono tabular-nums ${
                                          g.isBeneficGocharaFromMoon
                                            ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-800 dark:text-emerald-200'
                                            : 'glass-control text-slate-700 dark:text-slate-300'
                                        }`}
                                      >
                                        <strong>{g.graha}</strong>:{' '}
                                        {g.signChanged
                                          ? `${g.startSign}(L${g.startHouseL}/M${g.startHouseM})→${g.endSign}(L${g.endHouseL}/M${g.endHouseM})`
                                          : `${g.startSign}(L${g.startHouseL}/M${g.startHouseM})`}{' '}
                                        SAV:{g.savAtMidSign}
                                      </span>
                                    ))}
                                </div>
                                {overlayEval.chandrashtamaSpans.length > 0 && (
                                  <div className="text-[10px] font-mono tabular-nums text-rose-700 dark:text-rose-300">
                                    <strong>Chandrashtama Watch-Out Days (M8):</strong>{' '}
                                    {overlayEval.chandrashtamaSpans.map(c => `${c.startDate}..${c.endDate}`).join(' | ')}
                                  </div>
                                )}
                              </div>

                              {/* Ephemeral Personal Incident + Question -> Explicit Submit to Gemini Only */}
                              <div className="glass-subpanel border border-amber-500/35 rounded-xl p-3 space-y-2.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="text-xs font-extrabold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                                    <Sparkles className="w-3.5 h-3.5" />
                                    <span>Gemini-Only Overlay: Baseline Playout vs. Incident-Adjusted Playout</span>
                                  </div>
                                  <span className="text-[10px] font-mono text-emerald-700 dark:text-emerald-300">
                                    Memory-Only (Never Saved) &bull; Sends Only When You Submit
                                  </span>
                                </div>

                                <div className="space-y-2">
                                  <div>
                                    <div className="flex items-center justify-between mb-1">
                                      <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                                        Personal Incident Over This Period (optional, ephemeral — never cached/saved)
                                      </label>
                                      {(incidentVal || overlayQuestionVal) && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setPdIncidentByWindow(prev => {
                                              const next = { ...prev };
                                              delete next[winKey];
                                              return next;
                                            });
                                            setPdOverlayQuestionByWindow(prev => {
                                              const next = { ...prev };
                                              delete next[winKey];
                                              return next;
                                            });
                                          }}
                                          className="text-[10px] font-bold text-slate-600 dark:text-slate-400 hover:text-rose-700 dark:hover:text-rose-300 cursor-pointer"
                                        >
                                          Clear Input
                                        </button>
                                      )}
                                    </div>
                                    <textarea
                                      rows={2}
                                      value={incidentVal}
                                      onChange={(e) =>
                                        setPdIncidentByWindow(prev => ({ ...prev, [winKey]: e.target.value }))
                                      }
                                      placeholder="Describe what happened or may trigger in real life during this window (e.g., 'Passed over for promotion on Day 12', 'Family disagreement over house purchase', etc.)..."
                                      className="w-full glass-control focus:border-amber-500 dark:focus:border-amber-400 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none"
                                    />
                                  </div>

                                  <div className="flex flex-col lg:flex-row gap-2">
                                    <input
                                      type="text"
                                      value={overlayQuestionVal}
                                      onChange={(e) =>
                                        setPdOverlayQuestionByWindow(prev => ({ ...prev, [winKey]: e.target.value }))
                                      }
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter' && !isOverlayLoading) {
                                          handleRunPdWindowGeminiOverlay({
                                            winKey,
                                            pdIndex: item.pdOption.index,
                                            overlayEval,
                                            incidentText: incidentVal,
                                            userQuestion: overlayQuestionVal
                                          });
                                        }
                                      }}
                                      placeholder="Optional specific question for this window (leave blank for full 1. Without Incident + 2. With Incident comparison)..."
                                      className="flex-1 glass-control focus:border-cyan-500 dark:focus:border-cyan-400 rounded-lg px-3 py-1.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none"
                                    />

                                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setPdOverlayPromptOpenByWindow(prev => ({
                                            ...prev,
                                            [winKey]: !prev[winKey]
                                          }))
                                        }
                                        className="px-3 py-1.5 rounded-lg glass-control hover:brightness-105 text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer"
                                      >
                                        <Eye className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                                        <span>{isPromptExpanded ? 'Hide Gemini Prompt' : 'Inspect Gemini Prompt'}</span>
                                      </button>

                                      {isOverlayLoading && (
                                        <button
                                          type="button"
                                          onClick={() => handleCancelPdWindowGeminiOverlay(winKey)}
                                          className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/45 text-rose-800 dark:text-rose-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                                        >
                                          <X className="w-3.5 h-3.5" />
                                          <span>Cancel</span>
                                        </button>
                                      )}

                                      <button
                                        type="button"
                                        disabled={isOverlayLoading}
                                        onClick={() =>
                                          handleRunPdWindowGeminiOverlay({
                                            winKey,
                                            pdIndex: item.pdOption.index,
                                            overlayEval,
                                            incidentText: incidentVal,
                                            userQuestion: overlayQuestionVal
                                          })
                                        }
                                        className="px-3.5 py-1.5 rounded-lg glass-btn-primary text-slate-950 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                                      >
                                        {isOverlayLoading ? (
                                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                        ) : (
                                          <Send className="w-3.5 h-3.5" />
                                        )}
                                        <span>
                                          {isOverlayLoading
                                            ? 'Running Gemini...'
                                            : 'Submit to Gemini (Natal + Transit)'}
                                        </span>
                                      </button>
                                    </div>
                                  </div>
                                </div>

                                {/* Clear Inspectable / Copyable Gemini Prompt Viewer */}
                                {isPromptExpanded && inspectableGeminiPrompt && (
                                  <div className="glass-panel border border-amber-500/35 rounded-lg p-3 space-y-2">
                                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                      <span className="font-bold text-amber-800 dark:text-amber-300 tabular-nums">
                                        Gemini-Only Prompt ({inspectableGeminiPrompt.approxTokens.toLocaleString()} est. tokens &bull; {activeSplit.shortLabel})
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleCopyText(
                                            `pd-ov-prompt-${winKey}`,
                                            `${inspectableGeminiPrompt.systemInstruction}\n\n${inspectableGeminiPrompt.prompt}`
                                          )
                                        }
                                        className="px-2.5 py-1 rounded glass-control hover:brightness-105 text-[11px] font-bold text-slate-900 dark:text-white flex items-center gap-1.5 cursor-pointer"
                                      >
                                        {copiedKey === `pd-ov-prompt-${winKey}` ? (
                                          <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                                        ) : (
                                          <Copy className="w-3 h-3" />
                                        )}
                                        <span>{copiedKey === `pd-ov-prompt-${winKey}` ? 'Copied' : 'Copy Gemini Prompt'}</span>
                                      </button>
                                    </div>
                                    <pre className="max-h-64 overflow-auto p-2.5 rounded glass-subpanel text-[10.5px] font-mono text-slate-800 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                                      {`${inspectableGeminiPrompt.systemInstruction}\n\n${inspectableGeminiPrompt.prompt}`}
                                    </pre>
                                  </div>
                                )}

                                {/* Gemini Result (Strictly After Explicit User Submit) */}
                                {isOverlayLoading ? (
                                  <div className="py-6 flex flex-col items-center justify-center text-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                                    <Loader2 className="w-6 h-6 animate-spin text-amber-600 dark:text-amber-400" />
                                    <div className="font-bold text-amber-800 dark:text-amber-200">
                                      Synthesizing Gemini Natal + Transit Overlay ({activeSplit.label})...
                                    </div>
                                    <div className="text-[11px] text-slate-600 dark:text-slate-400">
                                      Building (1) Without-Incident Baseline and (2) With-Incident Real-Life Trajectory...
                                    </div>
                                  </div>
                                ) : overlayRes ? (
                                  overlayRes.success ? (
                                    <div className="glass-panel border border-amber-500/35 rounded-lg p-3.5 space-y-2.5">
                                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-300/60 dark:border-slate-800 pb-2 text-xs">
                                        <span className="font-extrabold text-amber-800 dark:text-amber-300">
                                          Google Gemini ({overlayRes.modelUsed}) &mdash; {activeSplit.label}
                                        </span>
                                        <div className="flex items-center gap-2">
                                          <span className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400">
                                            {(overlayRes.executionTimeMs / 1000).toFixed(2)}s
                                            {overlayRes.tokenTelemetry
                                              ? ` • ${overlayRes.tokenTelemetry.inputTokens.toLocaleString()} in / ${overlayRes.tokenTelemetry.outputTokens.toLocaleString()} out`
                                              : ''}
                                          </span>
                                          <button
                                            type="button"
                                            onClick={() => handleCopyText(`pd-ov-res-${winKey}`, overlayRes.answerMarkdown)}
                                            className="px-2 py-1 rounded glass-control hover:brightness-105 text-[11px] font-bold text-slate-900 dark:text-white flex items-center gap-1 cursor-pointer"
                                          >
                                            {copiedKey === `pd-ov-res-${winKey}` ? (
                                              <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                                            ) : (
                                              <Copy className="w-3 h-3" />
                                            )}
                                            <span>{copiedKey === `pd-ov-res-${winKey}` ? 'Copied' : 'Copy'}</span>
                                          </button>
                                          {confirmDeleteKey === `pdov-${winKey}` ? (
                                            <div className="flex items-center gap-1">
                                              <button
                                                type="button"
                                                onClick={() => handleDeletePdOverlayResult(winKey)}
                                                className="px-2 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-bold cursor-pointer"
                                              >
                                                Confirm
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => setConfirmDeleteKey(null)}
                                                className="px-2 py-1 rounded glass-control text-[10px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                                              >
                                                Cancel
                                              </button>
                                            </div>
                                          ) : (
                                            <button
                                              type="button"
                                              onClick={() => setConfirmDeleteKey(`pdov-${winKey}`)}
                                              className="px-2 py-1 rounded bg-rose-500/12 hover:bg-rose-500/22 border border-rose-500/35 text-rose-700 dark:text-rose-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                                              title="Delete this generated PD transit overlay result"
                                            >
                                              <Trash2 className="w-3 h-3" />
                                              <span>Delete</span>
                                            </button>
                                          )}
                                        </div>
                                      </div>
                                      <div>{renderSimpleMarkdown(overlayRes.answerMarkdown)}</div>
                                    </div>
                                  ) : (
                                    <div
                                      className={`text-xs rounded-lg p-2.5 border ${
                                        overlayRes.cancelled
                                          ? 'text-amber-900 dark:text-amber-200 bg-amber-500/12 border-amber-500/35'
                                          : 'text-rose-800 dark:text-rose-300 bg-rose-500/12 border-rose-500/35'
                                      }`}
                                    >
                                      {overlayRes.error}
                                    </div>
                                  )
                                ) : null}
                              </div>
                            </div>
                          ) : null}
                        </div>
                      );
                    })()}

                    {/* End of PD Card: Ask This PD -> Gemini / Fable / Both / Inspect Prompt */}
                    {renderAskCardFooter(
                      `pd-${item.pdOption.index}` as ReportLevelKey,
                      `PD #${item.pdOption.index} (${p.planet})`
                    )}
                  </div>
                );
              })}
          </div>
        )}
      </div>

      {/* =================================================================== */}
      {/* SECTION 3: INHERENT NATAL BASELINE & ALL DIVISIONAL VARGAS (COLLAPSIBLE) */}
      {/* =================================================================== */}
      <div className="glass-panel rounded-2xl overflow-hidden">
        <button
          onClick={() => setShowBaselineSection(!showBaselineSection)}
          className="w-full p-4 flex items-center justify-between gap-3 text-left hover:bg-slate-200/40 dark:hover:bg-slate-800/40 transition cursor-pointer"
        >
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            <div>
              <div className="text-sm font-bold text-slate-900 dark:text-white">
                Fixed Natal Baseline Promise (6 Aspects) &amp; Divisional Vargas (D2–D30)
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-400">
                Inspect {evaluation.personId}&apos;s permanent D1/D9/Vargas, SAV (337), Yogas/Doshas &amp; Jaimini 7-Karaka backbone
              </div>
            </div>
          </div>
          {showBaselineSection ? <ChevronUp className="w-4 h-4 text-slate-600 dark:text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-600 dark:text-slate-400" />}
        </button>

        {showBaselineSection && (
          <div className="p-4 pt-0 space-y-4 border-t border-slate-300/60 dark:border-slate-800/80">
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 pt-4">
              {visibleAspectIds.map(id => {
                const base = evaluation.baselineAspects[id];
                return (
                  <div key={id} className="glass-subpanel rounded-xl p-3 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                        <span className="text-amber-600 dark:text-amber-400">{ASPECT_ICONS[id]}</span>
                        <span>{base.label}</span>
                      </span>
                      <span className="text-xs font-mono tabular-nums font-bold text-amber-800 dark:text-amber-300">{base.score}% &bull; {base.band}</span>
                    </div>
                    <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">{base.verdict}</div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-400">{base.focusHousesSummary}</div>
                    <div className="text-[11px] text-sky-800 dark:text-sky-300/90 font-mono">{base.vargaSummary}</div>
                    {base.keyFactors.length > 0 && (
                      <div className="text-[11px] text-slate-600 dark:text-slate-400 pt-1 border-t border-slate-300/60 dark:border-slate-800/70">
                        {base.keyFactors.join(' • ')}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Divisional Varga Browser */}
            {/* === [ADDON: NATAL_V1_START] === */}
            {(() => {
              const vargaKeys = Object.keys(evaluation.vargas)
                .filter(code => code !== 'D1' && code !== 'D9')
                .sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
              const resolvedVargaTab = evaluation.vargas[activeVargaTab]
                ? activeVargaTab
                : (vargaKeys.includes('D10') ? 'D10' : vargaKeys[0] || Object.keys(evaluation.vargas)[0]);
              const activeVarga = resolvedVargaTab ? evaluation.vargas[resolvedVargaTab] : undefined;
              return (
                <div className="glass-subpanel rounded-xl p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                      Divisional Varga Charts ({Object.keys(evaluation.vargas).length} Charts Loaded)
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {vargaKeys.map(code => (
                        <button
                          key={code}
                          onClick={() => setActiveVargaTab(code)}
                          className={`px-2 py-1 rounded text-[11px] font-mono font-bold cursor-pointer transition ${
                            resolvedVargaTab === code
                              ? 'glass-btn-primary text-slate-950'
                              : 'glass-control text-slate-700 dark:text-slate-300 hover:brightness-105'
                          }`}
                        >
                          {code}
                        </button>
                      ))}
                    </div>
                  </div>

                  {activeVarga && (
                    <div>
                      <div className="text-xs text-amber-800 dark:text-amber-300 font-semibold mb-2">
                        {activeVarga.code} ({activeVarga.name}) &mdash; Lagna: {activeVarga.lagnaSign} {activeVarga.lagnaDeg}
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                        {activeVarga.houses.map(h => (
                          <div key={h.house} className="glass-control rounded-lg p-2 text-xs">
                            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400">
                              <span className="font-bold text-amber-800 dark:text-amber-300">H{h.house}</span>
                              <span>{h.sign}</span>
                            </div>
                            <div className="mt-1 text-slate-800 dark:text-slate-200 font-medium">
                              {h.planets.length > 0 ? h.planets.map(p => cleanNatalPlanetName(p)).join(', ') : <span className="text-slate-400 dark:text-slate-600">&mdash;</span>}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
            {/* === [ADDON: NATAL_V1_END] === */}
          </div>
        )}
      </div>
        </>
      )}

      {/* =================================================================== */}
      {/* VIEW 2: AI PREDICTION REPORTS DELIVERED (GEMINI PRO & CLAUDE FABLE) */}
      {/* Same Page Right Below Deterministic Scores                          */}
      {/* =================================================================== */}
      {viewDisplayMode !== 'scores_only' && (
        <div
          ref={reportsSectionRef}
          className="glass-panel rounded-2xl p-4 sm:p-5 space-y-4"
        >
          {/* Header + Batch Runner + Export */}
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-300/60 dark:border-slate-800/80 pb-4">
            <div className="flex items-start gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-purple-500/15 border border-purple-500/35 flex items-center justify-center text-purple-700 dark:text-purple-300 shrink-0">
                <MessageSquare className="w-5 h-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                    AI Prediction Reports Delivered — Gemini Pro &amp; Claude Fable 5.1
                  </h3>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-500/30">
                    {activeLevelPrompt.zeroTransitsVerified ? 'ZERO TRANSITS VERIFIED' : 'NATAL ONLY'}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 tabular-nums">
                  Full natal charts ({activeLevelPrompt.sectionSummary.length} Heartbeat sections, ~{activeLevelPrompt.approxTokens.toLocaleString()} tokens) sent per Dasha level to <strong className="text-amber-700 dark:text-amber-300">Google Gemini Pro</strong> and <strong className="text-purple-700 dark:text-purple-300">Claude Fable 5.1 (Phabble)</strong>.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {batchProgress?.active ? (
                <button
                  onClick={handleStopBatch}
                  className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-800 dark:text-rose-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5" />
                  <span className="tabular-nums">Stop Batch ({batchProgress.completed}/{batchProgress.total})</span>
                </button>
              ) : (
                <button
                  onClick={handleRunAllLevelsBatch}
                  className="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-amber-500 to-purple-500 hover:from-amber-400 hover:to-purple-400 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shadow"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Predict All Levels (MD + AD + 9 PDs)</span>
                </button>
              )}

              <button
                onClick={handleDownloadCompletePdf}
                className="px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shadow"
                title="Download complete formatted PDF covering MD/AD/PD1-9 scores, all Gemini & Fable predictions, and all follow-up Q&As"
              >
                {copiedKey === 'pdf-complete' ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <FileDown className="w-3.5 h-3.5" />
                )}
                <span>{copiedKey === 'pdf-complete' ? 'Complete PDF Saved' : 'Download Full PDF'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const activeSlot = reportsBySlot[makeSlotKey(activeReportLevel)]?.[activeProviderTab];
                  const sys = activeSlot?.systemInstruction || activeLevelPrompt.systemInstruction;
                  const usr = activeSlot?.promptSent || activeLevelPrompt.prompt;
                  handleCopyText('section-prompt', `${sys}\n\n${usr}`);
                }}
                className="px-3 py-1.5 rounded-lg glass-control hover:brightness-105 text-slate-800 dark:text-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                title="Copy the full prompt used for this Dasha level & model"
              >
                {copiedKey === 'section-prompt' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
                )}
                <span>{copiedKey === 'section-prompt' ? 'Prompt Copied!' : 'Copy Prompt'}</span>
              </button>

              <button
                onClick={handleDownloadAllReportsMarkdown}
                className="px-3 py-1.5 rounded-lg glass-control hover:brightness-105 text-slate-800 dark:text-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                title="Download all generated Gemini & Fable reports as Markdown"
              >
                <Download className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                <span>Download .MD</span>
              </button>

              {Object.keys(reportsBySlot).length > 0 && (
                confirmDeleteKey === 'dasha-all' ? (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={handleDeleteAllDashaReports}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Confirm Clear All</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteKey(null)}
                      className="px-2.5 py-1.5 rounded-lg glass-control text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteKey('dasha-all')}
                    className="px-3 py-1.5 rounded-lg bg-rose-500/12 hover:bg-rose-500/22 border border-rose-500/35 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    title="Delete all generated Dasha-level reports in this workspace"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear Reports</span>
                  </button>
                )
              )}
            </div>
          </div>

          {batchProgress?.active && (
            <div className="glass-subpanel border border-amber-500/35 rounded-xl p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-amber-800 dark:text-amber-300 flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{batchProgress.currentLabel}</span>
                </span>
                <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                  {batchProgress.completed} / {batchProgress.total} reports
                </span>
              </div>
              <div className="w-full h-1.5 bg-slate-300/70 dark:bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-amber-400 to-purple-400 transition-all duration-300"
                  style={{ width: `${Math.round((batchProgress.completed / batchProgress.total) * 100)}%` }}
                />
              </div>
            </div>
          )}

          {/* Optional Focus Question on Any Dasha Level */}
          <div className="glass-subpanel rounded-xl p-3.5 space-y-2.5">
            <div className="flex flex-col lg:flex-row gap-2.5">
              <input
                type="text"
                value={focusQuestion}
                onChange={(e) => setFocusQuestion(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !batchProgress?.active) {
                    handleAskDashaLevel(activeReportLevel, ['gemini_pro', 'claude_fable']);
                  }
                }}
                placeholder={`Optional question for ${activeLevelPrompt.scopeLabel} (e.g., "Do I get married over Surya dasha?" or leave blank for full 6-aspect report)...`}
                className="flex-1 glass-control focus:border-amber-500 dark:focus:border-amber-400 rounded-xl px-3.5 py-2 text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none"
              />

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {(Boolean(loadingBySlot[makeSlotKey(activeReportLevel)]?.gemini_pro) ||
                  Boolean(loadingBySlot[makeSlotKey(activeReportLevel)]?.claude_fable)) &&
                  !batchProgress?.active && (
                    <button
                      type="button"
                      onClick={() => handleCancelDashaLevel(activeReportLevel, ['gemini_pro', 'claude_fable'])}
                      className="px-3.5 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/45 text-rose-800 dark:text-rose-200 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Cancel Request</span>
                    </button>
                  )}
                <button
                  onClick={() => handleAskDashaLevel(activeReportLevel, ['gemini_pro'])}
                  disabled={Boolean(loadingBySlot[makeSlotKey(activeReportLevel)]?.gemini_pro) || Boolean(batchProgress?.active)}
                  className="px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/45 text-amber-800 dark:text-amber-300 font-bold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Ask Gemini</span>
                </button>
                <button
                  onClick={() => handleAskDashaLevel(activeReportLevel, ['claude_fable'])}
                  disabled={Boolean(loadingBySlot[makeSlotKey(activeReportLevel)]?.claude_fable) || Boolean(batchProgress?.active)}
                  className="px-3.5 py-2 rounded-xl bg-purple-500/15 hover:bg-purple-500/25 border border-purple-500/45 text-purple-800 dark:text-purple-300 font-bold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Ask Fable (Phabble)</span>
                </button>
                <button
                  onClick={() => handleAskDashaLevel(activeReportLevel, ['gemini_pro', 'claude_fable'])}
                  disabled={
                    Boolean(loadingBySlot[makeSlotKey(activeReportLevel)]?.gemini_pro) ||
                    Boolean(loadingBySlot[makeSlotKey(activeReportLevel)]?.claude_fable) ||
                    Boolean(batchProgress?.active)
                  }
                  className="px-4 py-2 rounded-xl glass-btn-primary text-slate-950 font-extrabold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Ask Both</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {curatedQuestions.map((q, idx) => (
                <button
                  key={idx}
                  onClick={() => handleAskDashaLevel(activeReportLevel, ['gemini_pro', 'claude_fable'], { overrideQuestion: q })}
                  disabled={Boolean(batchProgress?.active)}
                  className="text-left px-2.5 py-1 rounded-lg glass-control hover:brightness-105 text-[11px] text-slate-700 dark:text-slate-300 hover:text-amber-800 dark:hover:text-amber-300 transition cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          {/* Dasha Level Selector Tabs: MD | AD | PD #1..#9 */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400">
              <span className="font-bold uppercase tracking-wider">Select Dasha Level Report to View / Generate</span>
              <span className="font-mono text-amber-800 dark:text-amber-300 font-semibold">{activeLevelPrompt.scopeLabel}</span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[
                { key: 'md' as ReportLevelKey, label: `MD: ${evaluation.selectedMd.cleanMdLord}` },
                { key: 'ad' as ReportLevelKey, label: `AD: ${evaluation.selectedMd.cleanMdLord}–${evaluation.selectedAd.cleanAdLord}` },
                ...evaluation.pdWalkthrough.map(item => ({
                  key: `pd-${item.pdOption.index}` as ReportLevelKey,
                  label: `PD #${item.pdOption.index}: ${item.pdSummary.planet}`
                }))
              ].map(tab => {
                const slot = reportsBySlot[makeSlotKey(tab.key)] || {};
                const loading = loadingBySlot[makeSlotKey(tab.key)] || {};
                const isActive = activeReportLevel === tab.key;
                const gReady = Boolean(slot.gemini_pro?.success);
                const fReady = Boolean(slot.claude_fable?.success);
                const gErr = Boolean(slot.gemini_pro && !slot.gemini_pro.success);
                const fErr = Boolean(slot.claude_fable && !slot.claude_fable.success);

                return (
                  <button
                    key={tab.key}
                    onClick={() => setActiveReportLevel(tab.key)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border flex items-center gap-2 transition cursor-pointer ${
                      isActive
                        ? 'glass-btn-primary text-slate-950 border-amber-400 shadow'
                        : 'glass-control text-slate-800 dark:text-slate-300 hover:brightness-105'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className="flex items-center gap-1">
                      <span
                        title={gReady ? 'Gemini Ready' : gErr ? 'Gemini Error' : 'Gemini Not Run'}
                        className={`w-2 h-2 rounded-full ${
                          loading.gemini_pro
                            ? 'bg-amber-300 animate-ping'
                            : gReady
                            ? isActive
                              ? 'bg-emerald-900'
                              : 'bg-emerald-500 dark:bg-emerald-400'
                            : gErr
                            ? 'bg-rose-500'
                            : isActive
                            ? 'bg-slate-900/35'
                            : 'bg-slate-400 dark:bg-slate-700'
                        }`}
                      />
                      <span
                        title={fReady ? 'Fable Ready' : fErr ? 'Fable Error' : 'Fable Not Run'}
                        className={`w-2 h-2 rounded-full ${
                          loading.claude_fable
                            ? 'bg-purple-300 animate-ping'
                            : fReady
                            ? isActive
                              ? 'bg-purple-950'
                              : 'bg-purple-500 dark:bg-purple-400'
                            : fErr
                            ? 'bg-rose-500'
                            : isActive
                            ? 'bg-slate-900/35'
                            : 'bg-slate-400 dark:bg-slate-700'
                        }`}
                      />
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Prompt Inspector Drawer (when clicking any card's "Prompt" button or toggle below) */}
          {inspectedPrompt && (
            <div className="glass-subpanel border border-amber-500/40 rounded-xl p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-bold text-amber-800 dark:text-amber-300">
                    Inspected Prompt — {inspectedPrompt.promptResult.scopeLabel}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-500/30 font-mono text-[10px]">
                    {inspectedPrompt.promptResult.zeroTransitsVerified ? 'ZERO TRANSITS VERIFIED' : 'NATAL ONLY'}
                  </span>
                  <span className="text-slate-600 dark:text-slate-400 font-mono tabular-nums text-[11px]">
                    {inspectedPrompt.promptResult.charCount.toLocaleString()} chars &bull; ~{inspectedPrompt.promptResult.approxTokens.toLocaleString()} tokens
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() =>
                      handleCopyText(
                        'inspected-prompt',
                        `${inspectedPrompt.promptResult.systemInstruction}\n\n${inspectedPrompt.promptResult.prompt}`
                      )
                    }
                    className="px-2.5 py-1 rounded-lg glass-control hover:brightness-105 text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedKey === 'inspected-prompt' ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedKey === 'inspected-prompt' ? 'Copied' : 'Copy Prompt'}</span>
                  </button>
                  <button
                    onClick={() => setInspectedPrompt(null)}
                    className="px-2.5 py-1 rounded-lg glass-control hover:brightness-105 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {inspectedPrompt.promptResult.sectionSummary.map((sec, idx) => (
                  <span key={idx} className="px-2 py-0.5 rounded glass-control text-[10px] font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {sec.tag} ({sec.lines}L)
                  </span>
                ))}
              </div>
              <pre className="max-h-72 overflow-auto p-3 rounded-lg glass-subpanel text-[11px] font-mono text-slate-800 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                {`${inspectedPrompt.promptResult.systemInstruction}\n\n${inspectedPrompt.promptResult.prompt}`}
              </pre>
            </div>
          )}

          {/* Full-Width Provider Tabs: Google Gemini Pro | Claude Fable 5.1 (Phabble) */}
          {(() => {
            const slotKey = makeSlotKey(activeReportLevel);
            const activeSlotReports = reportsBySlot[slotKey] || {};
            const activeSlotLoading = loadingBySlot[slotKey] || {};

            const providerId = activeProviderTab;
            const report = activeSlotReports[providerId];
            const isLoading = Boolean(activeSlotLoading[providerId]);
            const isGemini = providerId === 'gemini_pro';
            const displayName = isGemini ? 'Google Gemini Pro' : 'Claude Fable 5.1 (Phabble)';
            const modelLabel = report?.modelUsed || LLM_PROVIDERS[providerId].model;
            const isPromptShown = Boolean(expandedPromptByProvider[providerId]);
            const activePromptText = `${report?.systemInstruction || activeLevelPrompt.systemInstruction}\n\n${
              report?.promptSent || activeLevelPrompt.prompt
            }`;
            const promptCopyKey = `prompt-${slotKey}-${providerId}`;

            const companionProvider: DualProviderId = isGemini ? 'claude_fable' : 'gemini_pro';
            const hasCompanionReport = Boolean(activeSlotReports[companionProvider]?.success);

            const followUpTurns = followUpsBySlot[slotKey]?.[providerId] || [];
            const isFollowUpLoading = Boolean(followUpLoadingBySlot[slotKey]?.[providerId]);
            const isCompanionFollowUpLoading = Boolean(followUpLoadingBySlot[slotKey]?.[companionProvider]);
            const draftKey = `${slotKey}|${providerId}`;
            const draftVal = followUpDrafts[draftKey] || '';

            return (
              <div className="space-y-3">
                {/* Provider Tab Selector Strip */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(['gemini_pro', 'claude_fable'] as DualProviderId[]).map(tabProvider => {
                    const tabReport = activeSlotReports[tabProvider];
                    const tabLoading = Boolean(activeSlotLoading[tabProvider]);
                    const tabFollowUps = followUpsBySlot[slotKey]?.[tabProvider] || [];
                    const isTabGemini = tabProvider === 'gemini_pro';
                    const isTabSelected = activeProviderTab === tabProvider;
                    const tabName = isTabGemini ? 'Google Gemini Pro' : 'Claude Fable 5.1 (Phabble)';

                    return (
                      <button
                        key={tabProvider}
                        onClick={() => setActiveProviderTab(tabProvider)}
                        className={`text-left px-4 py-3 rounded-xl border transition cursor-pointer flex items-center justify-between gap-3 ${
                          isTabSelected
                            ? isTabGemini
                              ? 'bg-amber-500/15 border-amber-500 dark:border-amber-400 ring-1 ring-amber-400/40 shadow-lg'
                              : 'bg-purple-500/15 border-purple-500 dark:border-purple-400 ring-1 ring-purple-400/40 shadow-lg'
                            : 'glass-control hover:brightness-105'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className={`text-sm font-extrabold truncate ${
                                isTabGemini ? 'text-amber-800 dark:text-amber-300' : 'text-purple-800 dark:text-purple-300'
                              }`}
                            >
                              {tabName}
                            </span>
                            <span className="px-2 py-0.5 rounded glass-subpanel text-[10px] font-mono text-slate-700 dark:text-slate-300 shrink-0">
                              {tabReport?.modelUsed || LLM_PROVIDERS[tabProvider].model}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-600 dark:text-slate-400 font-mono tabular-nums mt-0.5 truncate">
                            {tabLoading
                              ? 'Generating full natal report...'
                              : tabReport?.success
                              ? `Delivered in ${(tabReport.executionTimeMs / 1000).toFixed(2)}s${
                                  tabFollowUps.length > 0 ? ` • ${tabFollowUps.length} follow-up${tabFollowUps.length > 1 ? 's' : ''}` : ''
                                }`
                              : tabReport
                              ? 'Error — view details'
                              : 'Ready to generate'}
                          </div>
                        </div>

                        <div className="shrink-0">
                          {tabLoading ? (
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-amber-500/20 text-amber-800 dark:text-amber-300 text-[10px] font-bold border border-amber-500/40">
                              <Loader2 className="w-3 h-3 animate-spin" />
                              <span>Running</span>
                            </span>
                          ) : tabReport?.success ? (
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 text-[10px] font-bold border border-emerald-500/40">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Ready</span>
                            </span>
                          ) : tabReport ? (
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-rose-500/20 text-rose-800 dark:text-rose-300 text-[10px] font-bold border border-rose-500/40">
                              <AlertCircle className="w-3 h-3" />
                              <span>Issue</span>
                            </span>
                          ) : (
                            <span className="px-2 py-1 rounded-full glass-control text-slate-600 dark:text-slate-400 text-[10px] font-semibold">
                              Not Run
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Full-Width Active Provider Report Card */}
                <div
                  className={`glass-subpanel rounded-xl p-4 sm:p-5 space-y-4 ${
                    isGemini ? 'border-amber-500/40' : 'border-purple-500/40'
                  }`}
                >
                  {/* Provider Header */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-300/60 dark:border-slate-800 pb-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`text-base font-extrabold ${isGemini ? 'text-amber-800 dark:text-amber-300' : 'text-purple-800 dark:text-purple-300'}`}>
                          {displayName}
                        </span>
                        <span className="px-2 py-0.5 rounded glass-control text-[11px] font-mono text-slate-700 dark:text-slate-300">
                          {modelLabel}
                        </span>
                        <span className="px-2 py-0.5 rounded glass-control text-[11px] font-mono text-amber-800 dark:text-amber-200">
                          {activeLevelPrompt.scopeLabel}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 font-mono tabular-nums">
                        {report
                          ? `Execution: ${(report.executionTimeMs / 1000).toFixed(2)}s${
                              report.tokenTelemetry
                                ? ` • Tokens: ${report.tokenTelemetry.inputTokens.toLocaleString()} in / ${report.tokenTelemetry.outputTokens.toLocaleString()} out`
                                : ''
                            }`
                          : 'Click Generate / Regenerate to run this level with full natal charts'}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleCopyText(promptCopyKey, activePromptText)}
                        className="px-2.5 py-1.5 rounded-lg glass-control hover:brightness-105 text-xs font-bold text-cyan-800 dark:text-cyan-300 flex items-center gap-1.5 cursor-pointer"
                        title="Copy the exact system instruction & prompt used when calling this model"
                      >
                        {copiedKey === promptCopyKey ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
                        )}
                        <span>{copiedKey === promptCopyKey ? 'Prompt Copied!' : 'Copy Prompt'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedPromptByProvider(prev => ({
                            ...prev,
                            [providerId]: !prev[providerId]
                          }))
                        }
                        className="px-2.5 py-1.5 rounded-lg glass-control hover:brightness-105 text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                        <span>{isPromptShown ? 'Hide Prompt' : report?.promptSent ? 'Prompt Sent' : 'View Prompt'}</span>
                      </button>
                      {report?.success && (
                        <>
                          <button
                            onClick={() =>
                              handleDownloadSingleReportPdf(activeReportLevel, providerId, report, followUpTurns)
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5 cursor-pointer"
                            title="Download this level's prediction & all its follow-up Q&As as a formatted PDF"
                          >
                            {copiedKey === `pdf-tab-${activeReportLevel}-${providerId}` ? (
                              <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-300" />
                            ) : (
                              <FileDown className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-300" />
                            )}
                            <span>
                              {copiedKey === `pdf-tab-${activeReportLevel}-${providerId}`
                                ? 'Tab PDF Saved'
                                : 'Download Tab PDF'}
                            </span>
                          </button>
                          <button
                            onClick={() =>
                              handleCopyText(`${slotKey}-${providerId}`, report.answerMarkdown)
                            }
                            className="px-2.5 py-1.5 rounded-lg glass-control hover:brightness-105 text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer"
                          >
                            {copiedKey === `${slotKey}-${providerId}` ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            <span>{copiedKey === `${slotKey}-${providerId}` ? 'Copied' : 'Copy Report'}</span>
                          </button>
                          {confirmDeleteKey === `dasha-${slotKey}-${providerId}` ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleDeleteDashaReport(activeReportLevel, providerId)}
                                className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Confirm Delete</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteKey(null)}
                                className="px-2 py-1.5 rounded-lg glass-control text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteKey(`dasha-${slotKey}-${providerId}`)}
                              className="px-2.5 py-1.5 rounded-lg bg-rose-500/12 hover:bg-rose-500/22 border border-rose-500/35 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                              title={`Delete this ${displayName} report for ${activeReportLevel.toUpperCase()}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete</span>
                            </button>
                          )}
                        </>
                      )}
                      {report && !isLoading && (
                        confirmDeleteLevelKey === `${slotKey}-${providerId}` ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleDeleteDashaLevelReport(slotKey, providerId)}
                              className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Confirm Delete</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteLevelKey(null)}
                              className="px-2 py-1.5 rounded-lg glass-control text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteLevelKey(`${slotKey}-${providerId}`)}
                            className="px-2.5 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/35 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center gap-1 cursor-pointer"
                            title="Delete this generated report"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        )
                      )}
                      {isLoading && (
                        <button
                          type="button"
                          onClick={() =>
                            batchProgress?.active
                              ? handleStopBatch()
                              : handleCancelDashaLevel(activeReportLevel, [providerId])
                          }
                          className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/45 text-rose-800 dark:text-rose-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Cancel Request</span>
                        </button>
                      )}
                      <button
                        onClick={() => handleAskDashaLevel(activeReportLevel, [providerId], { skipScroll: true })}
                        disabled={isLoading || Boolean(batchProgress?.active)}
                        className={`px-3.5 py-1.5 rounded-lg text-xs font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow ${
                          isGemini
                            ? 'glass-btn-primary text-slate-950'
                            : 'bg-purple-500 hover:bg-purple-400 text-white'
                        }`}
                      >
                        {isLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                        <span>{isLoading ? 'Regenerating...' : report ? 'Regenerate Prediction' : 'Generate Prediction'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Expandable Prompt Viewer (Always available before, during, on error, or after delivery) */}
                  {isPromptShown && (
                    <div className="glass-panel border border-cyan-500/35 rounded-xl p-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-300/60 dark:border-slate-800 pb-2">
                        <span className="text-[11px] font-bold text-cyan-800 dark:text-cyan-300">
                          {report?.promptSent
                            ? `Prompt Sent to ${displayName} (${activeLevelPrompt.scopeLabel})`
                            : `Prompt Ready for ${displayName} (${activeLevelPrompt.scopeLabel})`}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyText(promptCopyKey, activePromptText)}
                          className="px-2.5 py-1 rounded-lg glass-control hover:brightness-105 text-[11px] font-bold text-slate-900 dark:text-white flex items-center gap-1.5 cursor-pointer"
                        >
                          {copiedKey === promptCopyKey ? (
                            <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <Copy className="w-3 h-3 text-cyan-600 dark:text-cyan-400" />
                          )}
                          <span>{copiedKey === promptCopyKey ? 'Prompt Copied!' : 'Copy Full Prompt'}</span>
                        </button>
                      </div>
                      <pre className="max-h-72 overflow-auto p-3 rounded-lg glass-subpanel text-[11px] font-mono text-slate-800 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                        {activePromptText}
                      </pre>
                    </div>
                  )}

                  {/* Full-Width Prediction Body */}
                  {isLoading ? (
                    <div className="py-12 flex flex-col items-center justify-center text-center gap-2.5 text-xs text-slate-700 dark:text-slate-300">
                      <Loader2 className={`w-7 h-7 animate-spin ${isGemini ? 'text-amber-600 dark:text-amber-400' : 'text-purple-600 dark:text-purple-400'}`} />
                      <div className="text-sm font-bold text-slate-900 dark:text-white">Synthesizing {activeLevelPrompt.scopeLabel}</div>
                      <div className="text-slate-600 dark:text-slate-400 max-w-xl">
                        Sending full natal charts (D1, D9, Vargas D2–D60, SAV/BAV, Shadbala, Yogas, Jaimini) to {displayName}...
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          batchProgress?.active
                            ? handleStopBatch()
                            : handleCancelDashaLevel(activeReportLevel, [providerId])
                        }
                        className="mt-2 px-3.5 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/45 text-rose-800 dark:text-rose-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Cancel Request</span>
                      </button>
                    </div>
                  ) : report ? (
                    report.success ? (
                      <div className="space-y-6">
                        <div className="w-full">
                          {renderSimpleMarkdown(report.answerMarkdown)}
                        </div>

                        {/* At the End of the Tab: Follow-Up Questions & Relative Impact */}
                        <div className="border-t border-slate-300/60 dark:border-slate-800 pt-5 space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <div className="text-sm font-extrabold text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                                <MessageSquare className="w-4 h-4" />
                                <span>
                                  Ask Follow-Up on This {isGemini ? 'Gemini Pro' : 'Claude Fable 5.1'} Prediction (Relative Impact &amp; Clarifications)
                                </span>
                              </div>
                              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                                Answers are anchored to this delivered prediction + all natal charts so you can evaluate relative impact across aspects and houses.
                              </p>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              {hasCompanionReport && (
                                <label className="flex items-center gap-2 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer select-none glass-control rounded-lg px-2.5 py-1">
                                  <input
                                    type="checkbox"
                                    checked={compareWithCompanion}
                                    onChange={(e) => setCompareWithCompanion(e.target.checked)}
                                    className="accent-amber-500 cursor-pointer"
                                  />
                                  <span>Include {isGemini ? 'Fable' : 'Gemini'} prediction context</span>
                                </label>
                              )}
                              <button
                                onClick={() => handleInspectFollowUpPrompt(activeReportLevel, providerId, draftVal)}
                                className="px-2.5 py-1 rounded-lg glass-control hover:brightness-105 text-[11px] font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1 cursor-pointer"
                                title="Inspect prompt sent with prior prediction for follow-up"
                              >
                                <Eye className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                                <span>Inspect Follow-Up Prompt</span>
                              </button>
                            </div>
                          </div>

                          {/* Delivered Follow-Up Answers Shown Right Here */}
                          {followUpTurns.length > 0 && (
                            <div className="space-y-3">
                              {followUpTurns.map((turn, tIdx) => (
                                <div
                                  key={turn.id}
                                  className="glass-panel rounded-xl p-4 space-y-2.5"
                                >
                                  <div className="flex items-start justify-between gap-2 border-b border-slate-300/60 dark:border-slate-800/80 pb-2">
                                    <div className="text-xs sm:text-sm font-bold text-amber-800 dark:text-amber-200">
                                      Follow-Up Q{tIdx + 1}: {turn.question}
                                    </div>
                                    <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                                      {turn.createdAt}
                                    </span>
                                  </div>

                                  {turn.result.success ? (
                                    <div className="space-y-2">
                                      <div>{renderSimpleMarkdown(turn.result.answerMarkdown)}</div>
                                      <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400 pt-2 border-t border-slate-300/60 dark:border-slate-800/60">
                                        <span>
                                          {turn.result.modelUsed} &bull; {(turn.result.executionTimeMs / 1000).toFixed(2)}s
                                          {turn.result.tokenTelemetry
                                            ? ` • ${turn.result.tokenTelemetry.inputTokens.toLocaleString()} in / ${turn.result.tokenTelemetry.outputTokens.toLocaleString()} out`
                                            : ''}
                                        </span>
                                        <button
                                          onClick={() => handleCopyText(`fu-${turn.id}`, turn.result.answerMarkdown)}
                                          className="text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white flex items-center gap-1 cursor-pointer"
                                        >
                                          {copiedKey === `fu-${turn.id}` ? (
                                            <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                          ) : (
                                            <Copy className="w-3.5 h-3.5" />
                                          )}
                                          <span>{copiedKey === `fu-${turn.id}` ? 'Copied' : 'Copy'}</span>
                                        </button>
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="text-xs text-rose-800 dark:text-rose-300 bg-rose-500/12 border border-rose-500/35 rounded-lg p-2.5">
                                      Follow-up failed: {turn.result.error}
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}

                          {isFollowUpLoading && (
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-800 dark:text-slate-200 glass-control rounded-xl px-4 py-3">
                              <div className="flex items-center gap-2">
                                <Loader2 className={`w-4 h-4 animate-spin ${isGemini ? 'text-amber-600 dark:text-amber-400' : 'text-purple-600 dark:text-purple-400'}`} />
                                <span>Analyzing relative impact on {displayName} prediction...</span>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleCancelFollowUp(activeReportLevel, ['gemini_pro', 'claude_fable'])}
                                className="px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/45 text-rose-800 dark:text-rose-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <X className="w-3 h-3" />
                                <span>Cancel</span>
                              </button>
                            </div>
                          )}

                          {/* Follow-Up Question Input */}
                          <div className="flex flex-col lg:flex-row gap-2">
                            <input
                              type="text"
                              value={draftVal}
                              onChange={(e) =>
                                setFollowUpDrafts(prev => ({ ...prev, [draftKey]: e.target.value }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && !isFollowUpLoading && draftVal.trim()) {
                                  handleAskFollowUp(activeReportLevel, [providerId], draftVal, draftKey);
                                }
                              }}
                              placeholder={`Ask ${displayName} a follow-up on this prediction to understand relative impact...`}
                              className="flex-1 glass-control focus:border-emerald-500 dark:focus:border-emerald-400 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none"
                            />
                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              {(isFollowUpLoading || isCompanionFollowUpLoading) && (
                                <button
                                  type="button"
                                  onClick={() => handleCancelFollowUp(activeReportLevel, ['gemini_pro', 'claude_fable'])}
                                  className="px-3.5 py-2.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/45 text-rose-800 dark:text-rose-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                  <span>Cancel Follow-Up</span>
                                </button>
                              )}
                              <button
                                onClick={() => handleAskFollowUp(activeReportLevel, [providerId], draftVal, draftKey)}
                                disabled={isFollowUpLoading || !draftVal.trim()}
                                className={`px-4 py-2.5 rounded-xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow ${
                                  isGemini
                                    ? 'glass-btn-primary text-slate-950'
                                    : 'bg-purple-500 hover:bg-purple-400 text-white'
                                }`}
                              >
                                <Send className="w-3.5 h-3.5" />
                                <span>Ask {isGemini ? 'Gemini' : 'Fable'} Follow-Up</span>
                              </button>

                              {hasCompanionReport && (
                                <button
                                  onClick={() =>
                                    handleAskFollowUp(
                                      activeReportLevel,
                                      ['gemini_pro', 'claude_fable'],
                                      draftVal,
                                      draftKey
                                    )
                                  }
                                  disabled={isFollowUpLoading || isCompanionFollowUpLoading || !draftVal.trim()}
                                  className="px-3.5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow"
                                >
                                  <Send className="w-3.5 h-3.5" />
                                  <span>Ask Both</span>
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Relative Impact Quick Prompts */}
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mr-1">
                              Relative Impact Prompts:
                            </span>
                            {relativeImpactFollowUpQuestions.map((q, idx) => (
                              <button
                                key={idx}
                                onClick={() => handleAskFollowUp(activeReportLevel, [providerId], q)}
                                disabled={isFollowUpLoading}
                                className="text-left px-2.5 py-1 rounded-lg glass-control hover:brightness-105 text-[11px] text-slate-700 dark:text-slate-300 hover:text-emerald-800 dark:hover:text-emerald-300 transition cursor-pointer disabled:opacity-50"
                              >
                                {q}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    ) : report.cancelled ? (
                      <div className="flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200 bg-amber-500/12 border border-amber-500/35 rounded-lg p-3.5">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                        <div className="space-y-1">
                          <div className="font-bold">{displayName} Request Cancelled</div>
                          <div className="text-slate-700 dark:text-slate-300">Request cancelled by user. Click Generate Prediction whenever you want to run again.</div>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-start justify-between gap-3 text-xs text-rose-800 dark:text-rose-300 bg-rose-500/12 border border-rose-500/35 rounded-lg p-3.5">
                        <div className="flex items-start gap-2">
                          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                          <div className="space-y-1">
                            <div className="font-bold">{displayName} Request Issue</div>
                            <div>{report.error}</div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopyText(promptCopyKey, activePromptText)}
                          className="shrink-0 px-2.5 py-1.5 rounded-lg glass-control hover:brightness-105 text-[11px] font-bold text-cyan-800 dark:text-cyan-300 flex items-center gap-1.5 cursor-pointer"
                          title="Copy the exact prompt used for this request"
                        >
                          {copiedKey === promptCopyKey ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
                          )}
                          <span>{copiedKey === promptCopyKey ? 'Prompt Copied!' : 'Copy Prompt Used'}</span>
                        </button>
                      </div>
                    )
                  ) : (
                    <div className="py-12 text-center space-y-3">
                      <div className="text-sm text-slate-800 dark:text-slate-300 font-semibold">
                        No {displayName} report generated yet for <span className="text-amber-700 dark:text-amber-300">{activeLevelPrompt.scopeLabel}</span>.
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 max-w-lg mx-auto">
                        Click <strong className={isGemini ? 'text-amber-700 dark:text-amber-300' : 'text-purple-700 dark:text-purple-300'}>Generate Prediction</strong> above or click <strong className="text-slate-900 dark:text-slate-200">Ask {isGemini ? 'Gemini' : 'Fable'}</strong> on any MD, AD, or PD card. Once delivered, the full-width report and follow-up Q&amp;A appear here.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          {/* Optional Other Model Bar (Sonnet / Haiku / Local Ollama Qwen) */}
          <div className="glass-subpanel rounded-xl p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                Alternate Engine Runner (Claude Sonnet 5.5 / Haiku 5.5 / Local Qwen 14B) for {activeLevelPrompt.scopeLabel}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={extraProvider}
                  onChange={(e) => {
                    const next = e.target.value as LLMProviderId;
                    setExtraProvider(next);
                    try {
                      localStorage.setItem('astro_llm_provider', next);
                    } catch {}
                  }}
                  className="glass-control rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-800 dark:text-slate-200 focus:outline-none focus:border-amber-400 cursor-pointer"
                >
                  <option value="claude_sonnet" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">{LLM_PROVIDERS.claude_sonnet.name}</option>
                  <option value="claude_haiku" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">{LLM_PROVIDERS.claude_haiku.name}</option>
                  <option value="local_qwen" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">{LLM_PROVIDERS.local_qwen.name}</option>
                  <option value="gemini_pro" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">{LLM_PROVIDERS.gemini_pro.name}</option>
                  <option value="claude_fable" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">{LLM_PROVIDERS.claude_fable.name}</option>
                </select>
                {isRunningExtraProvider && (
                  <button
                    type="button"
                    onClick={handleCancelExtraProvider}
                    className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/45 text-rose-800 dark:text-rose-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Cancel</span>
                  </button>
                )}
                <button
                  onClick={handleRunExtraProvider}
                  disabled={isRunningExtraProvider || Boolean(batchProgress?.active)}
                  className="px-3 py-1.5 rounded-lg glass-control hover:brightness-105 text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isRunningExtraProvider ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />}
                  <span>{isRunningExtraProvider ? 'Synthesizing...' : 'Run Selected Engine'}</span>
                </button>
              </div>
            </div>

            {extraProviderResult && (
              <div className="glass-panel rounded-xl p-3.5 space-y-2">
                <div className="flex items-center justify-between text-xs border-b border-slate-300/60 dark:border-slate-800 pb-2">
                  <span className="font-bold text-amber-800 dark:text-amber-300">
                    {extraProviderResult.success
                      ? `Alternate Report — ${extraProviderResult.modelUsed}`
                      : extraProviderResult.cancelled
                      ? 'Request Cancelled'
                      : 'Engine Issue'}
                  </span>
                  <span className="text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                    {(extraProviderResult.executionTimeMs / 1000).toFixed(2)}s
                  </span>
                </div>
                {extraProviderResult.success ? (
                  renderSimpleMarkdown(extraProviderResult.answerMarkdown)
                ) : (
                  <div className={`text-xs ${extraProviderResult.cancelled ? 'text-amber-800 dark:text-amber-200' : 'text-rose-800 dark:text-rose-300'}`}>
                    {extraProviderResult.error}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* FINAL SECTION: GENERAL LIFETIME NATAL PREDICTIONS (ENTIRE LIFE STREAM) */}
      {/* Evaluates ALL natal artifacts + full Vimshottari MD-AD-PD tree      */}
      {/* Irrespective of single Dasha-Bhukti; Upcoming First, Past Last      */}
      {/* =================================================================== */}
      <div className="glass-panel border border-emerald-500/35 rounded-2xl p-4 sm:p-5 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-300/60 dark:border-slate-800/80 pb-4">
          <div className="flex items-start gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center text-emerald-700 dark:text-emerald-300 shrink-0">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                  General Lifetime Natal Predictions — Entire Life Stream (Final Report)
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-500/30">
                  {lifetimeSystem === 'kp_system'
                    ? 'KP SYSTEM ONLY • ZERO TRANSITS'
                    : 'ZERO TRANSITS • ALL NATAL ARTIFACTS'}
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-sky-500/15 text-sky-800 dark:text-sky-300 border border-sky-500/30">
                  UPCOMING FIRST &bull; PAST LAST &bull; INCLUDES PD
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                {lifetimeSystem === 'kp_system' ? (
                  <>
                    Evaluates <strong className="text-slate-900 dark:text-slate-200 tabular-nums">{lifetimeEval.chronologicalAds.length} MD&ndash;AD corridors &amp; PDs</strong> strictly under <strong className="text-emerald-700 dark:text-emerald-300">KP System Only</strong> (12 Bhava Cuspal Sub-Lords, 4-Step ABCD, Money Capability, Earning Periods, Status &amp; Health).
                  </>
                ) : (
                  <>
                    Scans <strong className="text-slate-900 dark:text-slate-200 tabular-nums">{lifetimeEval.chronologicalAds.length} lifetime MD&ndash;AD corridors &amp; all Pratyantardashas (PDs)</strong> using purely natal charts (D1, D9, D2&ndash;D60 Vargas, Shadbala, SAV/BAV, Yogas/Doshas, Jaimini). Upcoming/Active windows rank first by %; Past/Elapsed periods appear last even if higher %.
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* System Mode Switcher */}
            {(() => {
              const pid = evaluation.personId;
              const hasPara = Boolean(lifetimeReportsByPerson[pid]?.[lifetimeAdapter]?.success);
              const hasKp = Boolean(lifetimeReportsByPerson[pid]?.[`kp_${lifetimeAdapter}`]?.success);
              const canCompare = hasPara && hasKp;
              return (
                <div className="flex items-center gap-1 glass-segmented rounded-xl p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setLifetimeSystem('parashara_jaimini');
                      setLifetimeCompareMode(false);
                      setLifetimeInspectedPrompt(null);
                    }}
                    className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer ${
                      lifetimeSystem === 'parashara_jaimini' && !lifetimeCompareMode
                        ? 'glass-control text-amber-800 dark:text-amber-300 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Parashara &amp; Jaimini
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLifetimeSystem('kp_system');
                      setLifetimeCompareMode(false);
                      setLifetimeInspectedPrompt(null);
                    }}
                    className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer ${
                      lifetimeSystem === 'kp_system' && !lifetimeCompareMode
                        ? 'bg-emerald-500 text-slate-950 shadow'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    KP System (KP Only)
                  </button>
                  {canCompare && (
                    <button
                      type="button"
                      onClick={() => setLifetimeCompareMode(v => !v)}
                      className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer ${
                        lifetimeCompareMode
                          ? 'bg-sky-500 text-slate-950 shadow'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      Compare Both
                    </button>
                  )}
                </div>
              );
            })()}

            <button
              onClick={() => setLifetimeInspectedPrompt(lifetimeInspectedPrompt ? null : activeLifetimePrompt)}
              className="px-3 py-1.5 rounded-lg glass-control hover:brightness-105 text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              <span>{lifetimeInspectedPrompt ? 'Hide Prompt' : 'Inspect Lifetime Prompt'}</span>
            </button>

            <button
              onClick={() => {
                const pid = evaluation.personId;
                const slotKey = resolveLifetimeSlotKey(lifetimeSystem, lifetimeAdapter);
                const rep = lifetimeReportsByPerson[pid]?.[slotKey];
                const fUps = lifetimeFollowUpsByPerson[pid]?.[slotKey] || [];
                const otherKey = lifetimeSystem === 'kp_system' ? lifetimeAdapter : `kp_${lifetimeAdapter}`;
                const companionReport = lifetimeReportsByPerson[pid]?.[otherKey];
                const scopeMode =
                  lifetimeCompareMode && rep?.success && companionReport?.success
                    ? 'compare_both'
                    : lifetimeSystem;

                exportLifetimeGeneralReportPdf({
                  evaluation,
                  profile: bundle?.profile,
                  lifetimeEval,
                  providerId: lifetimeAdapter,
                  report: rep,
                  followUps: fUps,
                  question: lifetimeQuestion,
                  systemScope: scopeMode,
                  kpModel,
                  kpDomains,
                  companionReport
                });
                setCopiedKey('pdf-lifetime');
                setTimeout(() => setCopiedKey(null), 2200);
              }}
              className="px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/45 text-emerald-800 dark:text-emerald-200 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
            >
              {copiedKey === 'pdf-lifetime' ? <Check className="w-3.5 h-3.5" /> : <FileDown className="w-3.5 h-3.5" />}
              <span>
                {copiedKey === 'pdf-lifetime'
                  ? 'Lifetime PDF Saved'
                  : lifetimeCompareMode
                  ? 'Download Compare PDF'
                  : lifetimeSystem === 'kp_system'
                  ? 'Download KP Lifetime PDF'
                  : 'Download Lifetime PDF'}
              </span>
            </button>

            {(() => {
              const pid = evaluation.personId;
              const slotKey = resolveLifetimeSlotKey(lifetimeSystem, lifetimeAdapter);
              const hasActiveLifetime = Boolean(lifetimeReportsByPerson[pid]?.[slotKey]);
              if (!hasActiveLifetime || lifetimeCompareMode) return null;
              const delKey = `lt-hdr-${pid}-${slotKey}`;
              return confirmDeleteKey === delKey ? (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleDeleteLifetimeReport(pid, slotKey)}
                    className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Confirm Delete</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteKey(null)}
                    className="px-2.5 py-1.5 rounded-lg glass-control text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteKey(delKey)}
                  className="px-3 py-1.5 rounded-lg bg-rose-500/12 hover:bg-rose-500/22 border border-rose-500/35 text-rose-700 dark:text-rose-300 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                  title="Delete the active generated Lifetime Report"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Report</span>
                </button>
              );
            })()}
          </div>
        </div>

        {/* KP-Only Scorecard when KP System is selected */}
        {lifetimeSystem === 'kp_system' && (
          <div className="glass-subpanel rounded-xl p-3.5 space-y-3 border border-emerald-500/30">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-300/60 dark:border-slate-800 pb-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                KP General Prediction Scorecard (12 CSLs &bull; 4-Step ABCD &bull; DBA Upcoming First)
              </span>
              <span
                className={`text-[11px] font-mono font-semibold ${
                  kpModel.hasExactPlacidus
                    ? 'text-emerald-700 dark:text-emerald-300'
                    : 'text-amber-700 dark:text-amber-300'
                }`}
              >
                {kpModel.hasExactPlacidus
                  ? `Placidus Cusps + ${kpModel.ayanamsaLabel} (Zero Transits)`
                  : 'Equal-House Fallback — Missing TOB/City (Cusp Verdicts Capped)'}
              </span>
            </div>

            {!kpModel.hasExactPlacidus && kpModel.missingBirthDataWarning && (
              <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-900 dark:text-amber-200 flex items-start gap-2">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-700 dark:text-amber-300" />
                <span>{kpModel.missingBirthDataWarning}</span>
              </div>
            )}

            <div className="glass-control rounded-xl px-3 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
              <div className="text-[11px] font-mono text-slate-700 dark:text-slate-200 min-w-0 flex-1">
                <span className="font-bold text-emerald-800 dark:text-emerald-300 mr-1.5">Ruling Planets:</span>
                <span>{kpRulingPlanets.summaryLine}</span>
                {kpHoraryResult && (
                  <span className="ml-2 text-indigo-700 dark:text-indigo-300">
                    &bull; Horary #{kpHoraryResult.horaryNumber}: {kpHoraryResult.slot.signName}{' '}
                    {kpHoraryResult.slot.startDegStr} ({kpHoraryResult.slot.starLord}/
                    {kpHoraryResult.slot.subLord})
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <input
                  type="number"
                  min={1}
                  max={249}
                  value={lifetimeHoraryStr}
                  onChange={e => setLifetimeHoraryStr(e.target.value)}
                  placeholder="Horary # (1-249)"
                  className="glass-control w-32 rounded-lg px-2.5 py-1 text-[11px] font-mono text-slate-900 dark:text-white placeholder:text-slate-500"
                />
                <input
                  type="text"
                  value={lifetimeQueryPlace}
                  onChange={e => setLifetimeQueryPlace(e.target.value)}
                  placeholder={evaluation.profile?.place_of_birth || 'Query City (for RP/Horary)'}
                  className="glass-control w-44 rounded-lg px-2.5 py-1 text-[11px] text-slate-900 dark:text-white placeholder:text-slate-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              <div className="glass-control rounded-xl p-3 space-y-1">
                <div className="flex items-center justify-between text-xs font-bold text-slate-900 dark:text-white">
                  <span className="flex items-center gap-1.5">
                    <Coins className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    Money Capability
                  </span>
                  <span className="font-mono text-emerald-700 dark:text-emerald-300">
                    {kpDomains.moneyCapabilityScore}% ({kpDomains.moneyCapabilityBand})
                  </span>
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                  {kpDomains.moneyDetail}
                </div>
              </div>

              <div className="glass-control rounded-xl p-3 space-y-1">
                <div className="flex items-center justify-between text-xs font-bold text-slate-900 dark:text-white">
                  <span className="flex items-center gap-1.5">
                    <Briefcase className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                    Status &amp; Authority Rise
                  </span>
                  <span className="font-mono text-sky-700 dark:text-sky-300">{kpDomains.statusBand}</span>
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                  {kpDomains.statusDetail}
                </div>
              </div>

              <div className="glass-control rounded-xl p-3 space-y-1">
                <div className="flex items-center justify-between text-xs font-bold text-slate-900 dark:text-white">
                  <span className="flex items-center gap-1.5">
                    <Activity className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    Health &amp; Vitality
                  </span>
                  <span className="font-mono text-emerald-700 dark:text-emerald-300">{kpDomains.healthBand}</span>
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                  {kpDomains.healthDetail}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-2.5">
              {[
                { title: 'Top KP Money & Earning Periods', rows: kpDomains.moneyTopPeriods, cls: 'text-amber-800 dark:text-amber-300' },
                { title: 'Top KP Status & Peak Periods', rows: kpDomains.statusTopPeriods, cls: 'text-sky-800 dark:text-sky-300' },
                { title: 'KP Health Watch-Out Corridors', rows: kpDomains.healthWatchPeriods, cls: 'text-rose-800 dark:text-rose-300' }
              ].map((grp, gIdx) => (
                <div key={gIdx} className="glass-control rounded-xl p-3 space-y-1.5">
                  <div className={`text-[11px] font-extrabold uppercase tracking-wider ${grp.cls}`}>
                    {grp.title}
                  </div>
                  <div className="space-y-1">
                    {grp.rows.slice(0, 4).map((r, rIdx) => (
                      <div
                        key={rIdx}
                        className="flex items-center justify-between gap-2 text-[11px] font-mono border-t border-slate-300/50 dark:border-slate-800/80 pt-1 first:border-t-0 first:pt-0"
                      >
                        <span className={r.isPast ? 'text-slate-500' : 'text-slate-800 dark:text-slate-200'}>
                          {r.mdLord}&ndash;{r.adLord} ({r.startDate.slice(0, 7)}..{r.endDate.slice(0, 7)})
                          {r.horizon === 'active' ? ' [ACTIVE]' : r.isPast ? ' [PAST]' : ''}
                        </span>
                        <span className="font-bold tabular-nums">{r.kpScore}%</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Deterministic Lifetime Windows Matrix (Upcoming First by %, Past Last by % + PD Sub-Windows) */}
        <div className="glass-subpanel rounded-xl p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'marriage', label: 'Marriage Benefit Windows', icon: <Heart className="w-3.5 h-3.5" /> },
                  { id: 'house', label: 'Buying a House / Property', icon: <Home className="w-3.5 h-3.5" /> },
                  { id: 'watchout', label: 'Entire-Life Watch-Out Periods', icon: <ShieldAlert className="w-3.5 h-3.5" /> },
                  { id: 'career', label: 'Career Peak Windows', icon: <Briefcase className="w-3.5 h-3.5" /> },
                  { id: 'finance', label: 'Wealth Gain Windows', icon: <Coins className="w-3.5 h-3.5" /> }
                ] as Array<{ id: LifetimeCategoryId; label: string; icon: React.ReactNode }>
              ).map(tab => (
                <button
                  key={tab.id}
                  onClick={() => setLifetimeCategory(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border flex items-center gap-1.5 cursor-pointer transition ${
                    lifetimeCategory === tab.id
                      ? tab.id === 'watchout'
                        ? 'bg-rose-500 text-white border-rose-400 shadow'
                        : 'bg-emerald-500 text-slate-950 border-emerald-400 shadow'
                      : 'glass-control text-slate-700 dark:text-slate-300 hover:brightness-105'
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 glass-segmented rounded-lg p-0.5 text-[11px]">
              {(
                [
                  { id: 'top4_upcoming_first', label: 'Top 4 (Upcoming First, Past Last)' },
                  { id: 'all_upcoming', label: 'Upcoming Only' },
                  { id: 'all_life_upcoming_first', label: 'All Life (Upcoming First)' }
                ] as const
              ).map(m => (
                <button
                  key={m.id}
                  onClick={() => setLifetimeListMode(m.id)}
                  className={`px-2 py-1 rounded font-semibold cursor-pointer transition ${
                    lifetimeListMode === m.id
                      ? 'glass-control text-emerald-800 dark:text-emerald-300 font-bold'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {(() => {
            const fullSorted = lifetimeEval.rankedByCategory[lifetimeCategory] || [];
            const visibleList =
              lifetimeListMode === 'top4_upcoming_first'
                ? lifetimeEval.top4WithPastLast[lifetimeCategory] || []
                : lifetimeListMode === 'all_upcoming'
                ? fullSorted.filter(x => !x.isPast)
                : fullSorted;

            return (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                {visibleList.slice(0, lifetimeListMode === 'all_life_upcoming_first' ? 12 : 8).map((win, idx) => {
                  const isWatch = lifetimeCategory === 'watchout';
                  const badgeCls =
                    win.horizon === 'active'
                      ? 'bg-amber-500/20 text-amber-800 dark:text-amber-300 border-amber-500/40'
                      : win.horizon === 'upcoming'
                      ? 'bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border-emerald-500/40'
                      : 'glass-control text-slate-600 dark:text-slate-400';

                  return (
                    <div
                      key={`${win.mdIndex}-${win.adIndex}-${idx}`}
                      className={`rounded-xl border p-3.5 space-y-2.5 ${
                        win.isPast
                          ? 'glass-subpanel opacity-85'
                          : isWatch
                          ? 'glass-panel bg-rose-500/5 border-rose-500/35'
                          : 'glass-panel'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-mono font-extrabold text-slate-900 dark:text-white tabular-nums">
                              #{idx + 1} &bull; {win.mdLord} MD &gt; {win.adLord} AD
                            </span>
                            <span className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border ${badgeCls}`}>
                              {win.horizon === 'active'
                                ? 'ACTIVE NOW'
                                : win.horizon === 'upcoming'
                                ? 'UPCOMING'
                                : 'PAST / ELAPSED (LAST)'}
                            </span>
                          </div>
                          <div className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400">
                            {win.startDate} to {win.endDate} ({win.totalDays}d) &bull; {win.sambandhaLabel}
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <span
                            className={`px-2.5 py-1 rounded-lg text-xs font-mono font-extrabold border tabular-nums ${
                              isWatch
                                ? 'bg-rose-500/20 text-rose-800 dark:text-rose-300 border-rose-500/40'
                                : win.score >= 72
                                ? 'bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border-emerald-500/40'
                                : 'bg-sky-500/20 text-sky-800 dark:text-sky-300 border-sky-500/40'
                            }`}
                          >
                            {win.score}% {isWatch ? 'Risk' : 'Possibility'}
                          </span>
                          <button
                            onClick={() => {
                              setSelectedMdIndex(win.mdIndex - 1);
                              setSelectedAdIndex(win.adIndex - 1);
                              window.scrollTo({ top: 0, behavior: 'smooth' });
                            }}
                            className="px-2 py-1 rounded glass-control hover:brightness-105 text-[10px] font-bold text-slate-800 dark:text-slate-200 cursor-pointer"
                            title="Load this MD > AD corridor in the Dasha explorer above"
                          >
                            Inspect AD
                          </button>
                        </div>
                      </div>

                      <div className="text-[11px] text-slate-700 dark:text-slate-300 leading-relaxed">
                        {win.rationale}
                      </div>

                      {/* Top PD Sub-Windows Inside This MD > AD */}
                      <div className="glass-subpanel rounded-lg p-2 space-y-1">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                          Top Pratyantardasha (PD) Sub-Windows Inside {win.mdLord}&ndash;{win.adLord}:
                        </div>
                        <div className="space-y-1">
                          {win.topPds.map(pd => (
                            <div
                              key={pd.pdIndex}
                              className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums border-t border-slate-300/60 dark:border-slate-800/80 pt-1 first:border-t-0 first:pt-0"
                            >
                              <span className={pd.isPast ? 'text-slate-500 dark:text-slate-500' : 'text-slate-800 dark:text-slate-200'}>
                                <strong className="text-amber-800 dark:text-amber-300">PD #{pd.pdIndex}: {pd.pdLord}</strong> ({pd.startDate}..{pd.endDate}, {pd.totalDays}d)
                                {pd.isPast ? ' [PAST]' : pd.horizon === 'active' ? ' [ACTIVE]' : ''}
                              </span>
                              <span
                                className={`font-bold ${
                                  isWatch
                                    ? 'text-rose-700 dark:text-rose-300'
                                    : pd.score >= 70
                                    ? 'text-emerald-700 dark:text-emerald-300'
                                    : 'text-sky-700 dark:text-sky-300'
                                }`}
                              >
                                {pd.score}%
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </div>

        {/* Global Life-Stream Question Input, Single Adapter Chooser & Presets */}
        {(() => {
          const activeLtSlotKey = resolveLifetimeSlotKey(lifetimeSystem, lifetimeAdapter);
          const isCurrentLoading = Boolean(lifetimeLoadingByPerson[evaluation.personId]?.[activeLtSlotKey]);
          const ltPresets =
            lifetimeSystem === 'kp_system'
              ? [
                  'KP Overall General Prediction: Evaluate Native\'s capability to get & keep money, best Money & Earning Periods, Status & Peak Authority Rise, and Health Watch-Outs (Upcoming First, Past Last).',
                  'KP Wealth & Money Earning Windows: What is the native\'s capability to accumulate money and which exact MD > AD > PD windows give peak earnings?',
                  'KP Status & Health Assessment: Evaluate position/reputation ceiling (1st/9th/10th/11th CSLs) and Health/Vitality caution periods (1st/6th/8th/12th CSLs).'
                ]
              : [
                  'When is the benefit period for marriage? Provide the top 3-4 highest-possibility windows with % scores and exact PD sub-windows (upcoming first, past last).',
                  'When is the benefit period for buying a house or real-estate property? Provide the top 3-4 highest-possibility windows with % scores and exact PD sub-windows (upcoming first, past last).',
                  'When are the critical periods to watch out for across the entire life? Provide top 3-4 periods with % risk, reasons, and exact PD sub-windows (upcoming first, past last).',
                  'Give a complete General Life Natal Prediction covering Marriage, Buying a House, Career & Wealth peaks, and Lifetime Watch-Outs with % and PD sub-windows (upcoming first, past last).'
                ];

          return (
            <div className="glass-subpanel rounded-xl p-3.5 space-y-2.5">
              <div className="flex flex-col lg:flex-row gap-2.5">
                <input
                  type="text"
                  value={lifetimeQuestion}
                  onChange={(e) => setLifetimeQuestion(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !isCurrentLoading) {
                      handleAskLifetimeGeneral();
                    }
                  }}
                  placeholder={
                    lifetimeSystem === 'kp_system'
                      ? 'Ask any KP-only lifetime question (money capability, earning periods, status rise, health) or leave blank for Full KP General Report...'
                      : 'Ask any entire-life question (e.g., "When is the benefit period for marriage?" or "When is the benefit period for buying a house?") or leave blank for Full General Life Report...'
                  }
                  className="flex-1 glass-control focus:border-emerald-500 dark:focus:border-emerald-400 rounded-xl px-3.5 py-2 text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none"
                />

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <div className="flex items-center gap-1.5 glass-control rounded-xl px-2.5 py-1.5">
                    <span className="text-[11px] font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider">Adapter:</span>
                    <select
                      value={lifetimeAdapter}
                      onChange={(e) => handleSelectLifetimeAdapter(e.target.value as LLMProviderId)}
                      className="bg-transparent text-xs font-bold text-slate-900 dark:text-white focus:outline-none cursor-pointer"
                      aria-label="Choose LLM Adapter for Lifetime Report"
                    >
                      <option value="gemini_pro" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">{LLM_PROVIDERS.gemini_pro.name}</option>
                      <option value="claude_fable" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">{LLM_PROVIDERS.claude_fable.name}</option>
                      <option value="claude_sonnet" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">{LLM_PROVIDERS.claude_sonnet.name}</option>
                      <option value="claude_haiku" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">{LLM_PROVIDERS.claude_haiku.name}</option>
                      <option value="local_qwen" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">{LLM_PROVIDERS.local_qwen.name}</option>
                    </select>
                  </div>
                  <button
                    onClick={() => handleAskLifetimeGeneral()}
                    disabled={isCurrentLoading}
                    className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow"
                  >
                    {isCurrentLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {isCurrentLoading
                        ? 'Synthesizing...'
                        : lifetimeSystem === 'kp_system'
                        ? 'Run KP Lifetime Report'
                        : 'Run Lifetime Report'}
                    </span>
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {ltPresets.map((q, idx) => (
                  <button
                    key={idx}
                    onClick={() => handleAskLifetimeGeneral(q)}
                    disabled={isCurrentLoading}
                    className="text-left px-2.5 py-1 rounded-lg glass-control hover:brightness-105 text-[11px] text-slate-700 dark:text-slate-300 hover:text-emerald-800 dark:hover:text-emerald-300 transition cursor-pointer disabled:opacity-50"
                  >
                    {q.split(':')[0]}{q.includes(':') ? ':' : ''} {q.includes('?') ? `${q.split('?')[0].split(':').pop()}?` : ''}
                  </button>
                ))}
              </div>
            </div>
          );
        })()}

        {/* Lifetime Prompt Inspector */}
        {lifetimeInspectedPrompt && (
          <div className="glass-subpanel border border-emerald-500/40 rounded-xl p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-bold text-emerald-800 dark:text-emerald-300 tabular-nums">
                  Inspected Lifetime Prompt ({lifetimeInspectedPrompt.approxTokens.toLocaleString()} est. tokens)
                </span>
                <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-500/30 font-mono text-[10px]">
                  {lifetimeInspectedPrompt.zeroTransitsVerified ? 'ZERO TRANSITS VERIFIED' : 'NATAL ONLY'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() =>
                    handleCopyText(
                      'lifetime-prompt',
                      `${lifetimeInspectedPrompt.systemInstruction}\n\n${lifetimeInspectedPrompt.prompt}`
                    )
                  }
                  className="px-2.5 py-1 rounded-lg glass-control hover:brightness-105 text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedKey === 'lifetime-prompt' ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedKey === 'lifetime-prompt' ? 'Copied' : 'Copy Prompt'}</span>
                </button>
                <button
                  onClick={() => setLifetimeInspectedPrompt(null)}
                  className="px-2.5 py-1 rounded-lg glass-control hover:brightness-105 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
            <pre className="max-h-72 overflow-auto p-3 rounded-lg glass-subpanel text-[11px] font-mono text-slate-800 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
              {`${lifetimeInspectedPrompt.systemInstruction}\n\n${lifetimeInspectedPrompt.prompt}`}
            </pre>
          </div>
        )}

        {/* Single Selected Adapter Lifetime AI Report + Compare Both Mode + Follow-Up Thread */}
        {(() => {
          const pid = evaluation.personId;
          const providerId = lifetimeAdapter;
          const slotKey = resolveLifetimeSlotKey(lifetimeSystem, providerId);
          const paraRep = lifetimeReportsByPerson[pid]?.[providerId];
          const kpRep = lifetimeReportsByPerson[pid]?.[`kp_${providerId}`];

          if (lifetimeCompareMode && paraRep?.success && kpRep?.success) {
            return (
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                {[
                  { title: `Parashara & Jaimini (${LLM_PROVIDERS[providerId]?.name || providerId})`, rep: paraRep, colSlotKey: providerId, cls: 'text-amber-800 dark:text-amber-300 border-amber-500/40' },
                  { title: `KP System Only (${LLM_PROVIDERS[providerId]?.name || providerId})`, rep: kpRep, colSlotKey: `kp_${providerId}`, cls: 'text-emerald-800 dark:text-emerald-300 border-emerald-500/40' }
                ].map((col, idx) => (
                  <div key={idx} className={`glass-subpanel rounded-xl p-4 space-y-3 border ${col.cls.split(' ').find(c => c.startsWith('border-')) || ''}`}>
                    <div className="flex items-center justify-between gap-2 border-b border-slate-300/60 dark:border-slate-800 pb-2">
                      <span className={`text-sm font-extrabold ${col.cls.split(' ').filter(c => !c.startsWith('border-')).join(' ')}`}>{col.title}</span>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-mono text-slate-600 dark:text-slate-400">
                          {(col.rep.executionTimeMs / 1000).toFixed(1)}s
                        </span>
                        {confirmDeleteKey === `lt-cmp-${pid}-${col.colSlotKey}` ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDeleteLifetimeReport(pid, col.colSlotKey)}
                              className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-bold cursor-pointer"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteKey(null)}
                              className="px-2 py-0.5 rounded glass-control text-[10px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteKey(`lt-cmp-${pid}-${col.colSlotKey}`)}
                            className="p-1 rounded hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 cursor-pointer transition"
                            title={`Delete ${col.title}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="max-h-[680px] overflow-y-auto pr-1">
                      {renderSimpleMarkdown(col.rep.answerMarkdown)}
                    </div>
                  </div>
                ))}
              </div>
            );
          }

          const report = lifetimeReportsByPerson[pid]?.[slotKey];
          const isLoading = Boolean(lifetimeLoadingByPerson[pid]?.[slotKey]);
          const isGemini = providerId === 'gemini_pro';
          const isFable = providerId === 'claude_fable';
          const displayName = LLM_PROVIDERS[providerId]?.name || providerId;
          const followUps = lifetimeFollowUpsByPerson[pid]?.[slotKey] || [];
          const isFuLoading = Boolean(lifetimeFollowUpLoadingByPerson[pid]?.[slotKey]);
          const fuDraftKey = `lt|${pid}|${slotKey}`;
          const fuDraft = lifetimeFollowUpDrafts[fuDraftKey] || '';
          const isPromptShown = Boolean(lifetimeExpandedPromptByProvider[slotKey]);

          const cardBorderCls = isGemini
            ? 'border-amber-500/40'
            : isFable
            ? 'border-purple-500/40'
            : 'border-emerald-500/40';
          const titleColorCls = isGemini
            ? 'text-amber-800 dark:text-amber-300'
            : isFable
            ? 'text-purple-800 dark:text-purple-300'
            : 'text-emerald-800 dark:text-emerald-300';
          const actionBtnCls = isGemini
            ? 'glass-btn-primary text-slate-950'
            : isFable
            ? 'bg-purple-500 hover:bg-purple-400 text-white'
            : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950';
          const spinnerColorCls = isGemini
            ? 'text-amber-600 dark:text-amber-400'
            : isFable
            ? 'text-purple-600 dark:text-purple-400'
            : 'text-emerald-600 dark:text-emerald-400';

          return (
            <div className={`glass-subpanel rounded-xl p-4 sm:p-5 space-y-4 ${cardBorderCls}`}>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-300/60 dark:border-slate-800 pb-3">
                <div>
                  <div className={`text-base font-extrabold ${titleColorCls}`}>
                    {displayName} &mdash; {lifetimeSystem === 'kp_system' ? 'KP System Only General Lifetime Report' : 'General Lifetime Report'}
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400">
                    {report
                      ? `Execution: ${(report.executionTimeMs / 1000).toFixed(2)}s${report.tokenTelemetry ? ` • Tokens: ${report.tokenTelemetry.inputTokens.toLocaleString()} in / ${report.tokenTelemetry.outputTokens.toLocaleString()} out` : ''}`
                      : `Selected Adapter: ${displayName} • Evaluates full life stream (Upcoming First, Past Last + PD sub-windows)`}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {report?.success && (
                    <>
                      <button
                        onClick={() => handleCopyText(`lt-${pid}-${slotKey}`, report.answerMarkdown)}
                        className="px-2.5 py-1.5 rounded-lg glass-control hover:brightness-105 text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer"
                      >
                        {copiedKey === `lt-${pid}-${slotKey}` ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedKey === `lt-${pid}-${slotKey}` ? 'Copied' : 'Copy Report'}</span>
                      </button>
                      <button
                        onClick={() =>
                          setLifetimeExpandedPromptByProvider(prev => ({ ...prev, [slotKey]: !prev[slotKey] }))
                        }
                        className="px-2.5 py-1.5 rounded-lg glass-control hover:brightness-105 text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                        <span>{isPromptShown ? 'Hide Prompt' : 'Prompt Sent'}</span>
                      </button>
                      {confirmDeleteKey === `lt-card-${pid}-${slotKey}` ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleDeleteLifetimeReport(pid, slotKey)}
                            className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Confirm Delete</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteKey(null)}
                            className="px-2 py-1.5 rounded-lg glass-control text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteKey(`lt-card-${pid}-${slotKey}`)}
                          className="px-2.5 py-1.5 rounded-lg bg-rose-500/12 hover:bg-rose-500/22 border border-rose-500/35 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                          title="Delete this generated Lifetime Report"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete</span>
                        </button>
                      )}
                    </>
                  )}
                  {report && !isLoading && (
                    confirmDeleteLifetimeKey === `${pid}|${slotKey}` ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleDeleteLifetimeReport(pid, slotKey)}
                          className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Confirm Delete</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteLifetimeKey(null)}
                          className="px-2 py-1.5 rounded-lg glass-control text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteLifetimeKey(`${pid}|${slotKey}`)}
                        className="px-2.5 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/35 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center gap-1 cursor-pointer"
                        title="Delete this generated lifetime report"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    )
                  )}
                  <button
                    onClick={() => handleAskLifetimeGeneral()}
                    disabled={isLoading}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow ${actionBtnCls}`}
                  >
                    {isLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                    <span>
                      {isLoading
                        ? 'Synthesizing...'
                        : report
                        ? lifetimeSystem === 'kp_system'
                          ? 'Regenerate KP Report'
                          : 'Regenerate Lifetime Report'
                        : lifetimeSystem === 'kp_system'
                        ? 'Generate KP Lifetime Report'
                        : 'Generate Lifetime Report'}
                    </span>
                  </button>
                </div>
              </div>

              {isLoading ? (
                <div className="py-10 flex flex-col items-center justify-center text-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                  <Loader2 className={`w-7 h-7 animate-spin ${spinnerColorCls}`} />
                  <div className="text-sm font-bold text-slate-900 dark:text-white">
                    {lifetimeSystem === 'kp_system'
                      ? `Evaluating KP Cuspal Sub-Lords & Life Stream (${lifetimeEval.chronologicalAds.length} ADs + PDs)`
                      : `Analyzing Entire Life Stream (${lifetimeEval.chronologicalAds.length} ADs + PDs)`}
                  </div>
                  <div className="text-slate-600 dark:text-slate-400 max-w-xl">
                    {lifetimeSystem === 'kp_system'
                      ? `Sending 12 KP Cusps, 4-Step ABCD significators, Money Capability, Status, Health & DBA timeline to ${displayName}...`
                      : `Sending complete natal charts + lifetime Vimshottari timeline (Upcoming First, Past Last) to ${displayName}...`}
                  </div>
                </div>
              ) : report ? (
                report.success ? (
                  <div className="space-y-5">
                    {isPromptShown && (
                      <pre className="max-h-72 overflow-auto p-3 rounded-lg glass-subpanel text-[11px] font-mono text-slate-800 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                        {`${report.systemInstruction}\n\n${report.promptSent}`}
                      </pre>
                    )}
                    <div>{renderSimpleMarkdown(report.answerMarkdown)}</div>

                    {/* Follow-Up Questions on Lifetime Report */}
                    <div className="border-t border-slate-300/60 dark:border-slate-800 pt-4 space-y-3">
                      <div className="text-sm font-extrabold text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                        <MessageSquare className="w-4 h-4" />
                        <span>Ask Follow-Up on {lifetimeSystem === 'kp_system' ? 'KP' : 'General'} Lifetime Report ({displayName})</span>
                      </div>

                      {followUps.length > 0 && (
                        <div className="space-y-2.5">
                          {followUps.map((t, tIdx) => (
                            <div key={t.id} className="glass-panel rounded-xl p-3.5 space-y-2">
                              <div className="flex items-center justify-between text-xs font-bold text-amber-800 dark:text-amber-200 border-b border-slate-300/60 dark:border-slate-800/80 pb-1.5">
                                <span>Follow-Up Q{tIdx + 1}: {t.question}</span>
                                <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">{t.createdAt}</span>
                              </div>
                              {t.result.success ? (
                                <div>{renderSimpleMarkdown(t.result.answerMarkdown)}</div>
                              ) : (
                                <div className="text-xs text-rose-800 dark:text-rose-300">{t.result.error}</div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="flex flex-col lg:flex-row gap-2">
                        <input
                          type="text"
                          value={fuDraft}
                          onChange={(e) => setLifetimeFollowUpDrafts(prev => ({ ...prev, [fuDraftKey]: e.target.value }))}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !isFuLoading && fuDraft.trim()) {
                              handleAskLifetimeFollowUp(providerId, fuDraft, fuDraftKey);
                            }
                          }}
                          placeholder={
                            lifetimeSystem === 'kp_system'
                              ? 'Ask a KP follow-up on Money Capability, Earning Periods, Status, Health, or exact MD > AD > PD windows...'
                              : 'Ask a follow-up comparing percentages, PD windows, or specific life events...'
                          }
                          className="flex-1 glass-control focus:border-emerald-500 dark:focus:border-emerald-400 rounded-xl px-3.5 py-2 text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none"
                        />
                        <button
                          onClick={() => handleAskLifetimeFollowUp(providerId, fuDraft, fuDraftKey)}
                          disabled={isFuLoading || !fuDraft.trim()}
                          className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
                        >
                          {isFuLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                          <span>Ask Follow-Up</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="text-xs text-rose-800 dark:text-rose-300 bg-rose-500/12 border border-rose-500/35 rounded-lg p-3">
                    {report.error}
                  </div>
                )
              ) : (
                <div className="py-8 text-center text-xs text-slate-600 dark:text-slate-400">
                  Choose your adapter above and click a preset question or{' '}
                  <strong className="text-emerald-700 dark:text-emerald-300">
                    {lifetimeSystem === 'kp_system' ? 'Run KP Lifetime Report' : 'Run Lifetime Report'}
                  </strong>.
                </div>
              )}
            </div>
          );
        })()}
      </div>
    </div>
  );
};

