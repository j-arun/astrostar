import React, { useState, useMemo, useEffect } from 'react';
import {
  Server,
  Play,
  Copy,
  Download,
  CheckCircle2,
  Calendar,
  Clock,
  Sparkles,
  Code2,
  Search,
  ArrowRight,
  Terminal,
  RefreshCw,
  Hash,
  Table,
  Compass,
  AlertCircle,
  Globe,
  Orbit,
  Eye,
  FileText,
  ShieldCheck,
  Wifi,
  WifiOff,
  Activity,
  ChevronDown,
  ChevronUp,
  Layers,
  Save
} from 'lucide-react';
import {
  HoroscopeApiResponse,
  DashaIntervalItem,
  DashaEvaluationRating,
  DashaEvaluationRecord,
  executeHoroscopeTimelineQuery,
  normalizeDateString,
  generateLlmMarkdown,
  fetchHoroscopeFromApi,
  pingApiHealth,
  ApiFetchResult,
  fetchDashaEvaluations,
  fetchDashaPds,
  getCurrentMonthDateRange,
  getDashaEvaluationKey,
  saveDashaEvaluation,
  AntardashaNarrativeIdentity,
  CachedAntardashaNarrative,
  getAntardashaNarrativeKey,
  loadAntardashaNarratives,
  loadAntardashaPromptOverrides,
  storeAntardashaNarrative
} from '../data/apiService';
import { START_CMD_TEXT, START_SH_TEXT } from '../data/scriptData';
import { getFullVimshottariTimeline, calculateVimshottariTimelineForProfile } from '../data/dashaCalculator';
import { DashaAdNarrativeCard } from './DashaAdNarrativeCard';
import { PdFeedItem } from '../utils/dashaNarrativeStyler';

interface RestApiStudioProps {
  apiPersonId: string;
  setApiPersonId: (id: string) => void;
  apiStartDate: string;
  setApiStartDate: (d: string) => void;
  apiEndDate: string;
  setApiEndDate: (d: string) => void;
  apiResponse: HoroscopeApiResponse | null;
  setApiResponse: (res: HoroscopeApiResponse) => void;
  copyToClipboard: (text: string, label: string) => void;
  copied: string | null;
  downloadFile: (filename: string, content: string, type: string) => void;
}

// 27 Nakshatra Planetary Lord Mapping (UI-only 3-letter abbreviation: Sat, Jup, Mar, etc.)
export function getStarLordShort(starName?: string): string {
  if (!starName) return '';
  const s = starName.toLowerCase().trim();

  // Ketu (Ket): Ashwini, Magha, Mula
  if (s.includes('ashwini') || s.includes('asvini') || s.includes('aswini') || 
      s.includes('magha') || s.includes('makam') || s.includes('magam') || 
      s.includes('mula') || s.includes('moolam') || s.includes('moola')) {
    return 'Ket';
  }

  // Venus (Ven): Bharani, Purva Phalguni, Purva Ashadha
  if (s.includes('bharani') || s.includes('parani') || 
      s.includes('purva phalguni') || s.includes('pooram') || s.includes('pubba') || 
      s.includes('purva ashadha') || s.includes('pooradam') || s.includes('purvashada')) {
    return 'Ven';
  }

  // Sun (Sun): Krittika, Uttara Phalguni, Uttara Ashadha
  if (s.includes('krittika') || s.includes('krithika') || s.includes('karthigai') || 
      s.includes('uttara phalguni') || s.includes('uthiram') || s.includes('uttaraphalguni') || 
      s.includes('uttara ashadha') || s.includes('uthiradam') || s.includes('uttarashada')) {
    return 'Sun';
  }

  // Moon (Moo): Rohini, Hasta, Shravana
  if (s.includes('rohini') || s.includes('rohithi') || 
      s.includes('hasta') || s.includes('hastham') || 
      s.includes('shravana') || s.includes('thiruvonam') || s.includes('sravana')) {
    return 'Moo';
  }

  // Mars (Mar): Mrigashira, Chitra, Dhanishta
  if (s.includes('mrigashira') || s.includes('mrigashirsham') || s.includes('mirugaseeridam') || 
      s.includes('chitra') || s.includes('chithirai') || 
      s.includes('dhanishta') || s.includes('avittam')) {
    return 'Mar';
  }

  // Rahu (Rah): Ardra, Swati, Shatabhisha
  if (s.includes('ardra') || s.includes('thiruvathirai') || s.includes('arudra') || 
      s.includes('swati') || s.includes('swathi') || 
      s.includes('shatabhisha') || s.includes('sadayam') || s.includes('satabhisha')) {
    return 'Rah';
  }

  // Jupiter (Jup): Punarvasu, Vishakha, Purva Bhadrapada
  if (s.includes('punarvasu') || s.includes('punarpoosam') || 
      s.includes('vishakha') || s.includes('visakam') || 
      s.includes('purva bhadra') || s.includes('poorattathi') || s.includes('poorvabhadra')) {
    return 'Jup';
  }

  // Saturn (Sat): Pushya, Anuradha, Uttara Bhadrapada
  if (s.includes('pushya') || s.includes('poosam') || s.includes('pushyami') || 
      s.includes('anuradha') || s.includes('anusham') || 
      s.includes('uttara bhadra') || s.includes('uthirattathi') || s.includes('uttarabhadra')) {
    return 'Sat';
  }

  // Mercury (Mer): Ashlesha, Jyeshtha, Revati
  if (s.includes('ashlesha') || s.includes('ayilyam') || s.includes('aslesha') || 
      s.includes('jyeshtha') || s.includes('kettai') || s.includes('jyeshta') || 
      s.includes('revati') || s.includes('revathi')) {
    return 'Mer';
  }

  return '';
}

export default function RestApiStudio({
  apiPersonId,
  setApiPersonId,
  apiStartDate,
  setApiStartDate,
  apiEndDate,
  setApiEndDate,
  apiResponse,
  setApiResponse,
  copyToClipboard,
  copied,
  downloadFile
}: RestApiStudioProps) {
  const [loading, setLoading] = useState(false);
  const [activeSubTab, setActiveSubTab] = useState<'timeline' | 'natal' | 'transit' | 'markdown' | 'json' | 'clients'>('transit');
  const [dashaSearch, setDashaSearch] = useState('');
  const [selectedChartType, setSelectedChartType] = useState<'D1' | 'D9'>('D1');
  const [transitViewMode, setTransitViewMode] = useState<'timeline_events' | 'saturn_tracker' | 'snapshot_start' | 'snapshot_end'>('timeline_events');
  const [transitSearch, setTransitSearch] = useState('');
  const [selectedGrahaFilter, setSelectedGrahaFilter] = useState<string>('all');
  const [markdownView, setMarkdownView] = useState<'preview' | 'raw'>('preview');
  const [apiBaseUrl, setApiBaseUrl] = useState('');
  const [outputFormat, setOutputFormat] = useState<'full' | 'llm_markdown'>('full');
  const [backendStatus, setBackendStatus] = useState<{ ok: boolean; statusText: string; latencyMs: number; details?: any; endpointUsed?: string } | null>(null);
  const [pinging, setPinging] = useState(false);
  const [lastFetchMeta, setLastFetchMeta] = useState<{ source: 'live_server' | 'fallback_simulator'; statusCode: number; durationMs: number; error?: string; endpointUsed?: string } | null>(null);
  const [rawServerMarkdown, setRawServerMarkdown] = useState<string | null>(null);
  const [dashaDatabaseRecords, setDashaDatabaseRecords] = useState<DashaEvaluationRecord[]>([]);
  const [dashaEvaluations, setDashaEvaluations] = useState<Record<string, DashaEvaluationRecord>>({});
  const [dashaLoadState, setDashaLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [dashaLoadError, setDashaLoadError] = useState<string | null>(null);
  const [dashaSaveStates, setDashaSaveStates] = useState<Record<string, 'dirty' | 'saving' | 'saved' | 'error'>>({});
  const [dashaSaveErrors, setDashaSaveErrors] = useState<Record<string, string>>({});
  const [adNarratives, setAdNarratives] = useState<Record<string, CachedAntardashaNarrative>>(loadAntardashaNarratives);
  const [adPromptOverrides, setAdPromptOverrides] = useState<Record<string, string>>(loadAntardashaPromptOverrides);

  // Collapsible section toggles for SAP Query Studio (3 Sections)
  const [expandQueryParams, setExpandQueryParams] = useState<boolean>(true);
  const [expandResponseStudio, setExpandResponseStudio] = useState<boolean>(true);
  const [expandDashaReference, setExpandDashaReference] = useState<boolean>(true);
  const dashaPersonId = apiResponse?.person_id ?? apiPersonId;

  useEffect(() => {
    let isCurrent = true;
    setDashaLoadState('loading');
    setDashaLoadError(null);
    setDashaDatabaseRecords([]);
    setDashaEvaluations({});
    setAdNarratives(loadAntardashaNarratives());
    setAdPromptOverrides(loadAntardashaPromptOverrides());

    fetchDashaEvaluations(apiBaseUrl, dashaPersonId)
      .then(records => {
        if (!isCurrent) return;
        setDashaDatabaseRecords(records);
        setDashaEvaluations(Object.fromEntries(
          records.map(record => [getDashaEvaluationKey(dashaPersonId, record), record])
        ));
        setDashaLoadState('ready');
      })
      .catch(error => {
        if (!isCurrent) return;
        setDashaLoadError(error.message || 'Could not load PD notes from PostgreSQL.');
        setDashaLoadState('error');
      });

    return () => {
      isCurrent = false;
    };
  }, [apiBaseUrl, dashaPersonId]);


  // Resolved transit timeline: always guarantees 9 Grahas Gochara timeline for all views
  const activeTransitTimeline = useMemo(() => {
    if (apiResponse?.transit_ephemeris_timeline) {
      return apiResponse.transit_ephemeris_timeline;
    }
    return executeHoroscopeTimelineQuery(apiPersonId, apiStartDate, apiEndDate).transit_ephemeris_timeline;
  }, [apiResponse, apiPersonId, apiStartDate, apiEndDate]);

  const testBackendConnection = async (targetUrl?: string) => {
    const urlToTest = targetUrl !== undefined ? targetUrl : apiBaseUrl;
    setPinging(true);
    try {
      const res = await pingApiHealth(urlToTest);
      setBackendStatus(res);
      if (res.ok && res.endpointUsed && res.endpointUsed !== apiBaseUrl && res.endpointUsed !== 'relative /api') {
        setApiBaseUrl(res.endpointUsed);
      }
    } finally {
      setPinging(false);
    }
  };

  useEffect(() => {
    testBackendConnection();
  }, [apiBaseUrl]);

  // Automatically refresh and execute query whenever the person ID changes from the top dropdown
  useEffect(() => {
    handleRunQuery();
  }, [apiPersonId]);

  const handleRunQuery = async () => {
    setLoading(true);
    try {
      const result = await fetchHoroscopeFromApi(apiBaseUrl, apiPersonId, apiStartDate, apiEndDate, outputFormat);
      setApiResponse(result.data);
      if (result.rawMarkdown) {
        setRawServerMarkdown(result.rawMarkdown);
      }
      setLastFetchMeta({
        source: result.source,
        statusCode: result.statusCode,
        durationMs: result.durationMs,
        error: result.error,
        endpointUsed: result.endpointUsed
      });
      if (result.source === 'live_server' && result.endpointUsed) {
        const cleanBase = result.endpointUsed.replace(/\/api\/horoscope\/query$/, '');
        if (cleanBase && cleanBase !== apiBaseUrl) {
          setApiBaseUrl(cleanBase);
        }
      }
    } finally {
      setLoading(false);
    }
  };

  const applyPreset = async (start: string, end: string) => {
    setApiStartDate(start);
    setApiEndDate(end);
    setLoading(true);
    try {
      const result = await fetchHoroscopeFromApi(apiBaseUrl, apiPersonId, start, end, outputFormat);
      setApiResponse(result.data);
      if (result.rawMarkdown) {
        setRawServerMarkdown(result.rawMarkdown);
      }
      setLastFetchMeta({
        source: result.source,
        statusCode: result.statusCode,
        durationMs: result.durationMs,
        error: result.error,
        endpointUsed: result.endpointUsed
      });
      if (result.source === 'live_server' && result.endpointUsed) {
        const cleanBase = result.endpointUsed.replace(/\/api\/horoscope\/query$/, '');
        if (cleanBase && cleanBase !== apiBaseUrl) {
          setApiBaseUrl(cleanBase);
        }
      }
    } finally {
      setLoading(false);
    }
  };

  // Filter dasha intervals based on user search
  const filteredIntervals = useMemo(() => {
    if (!apiResponse) return [];
    const list = apiResponse.vimshottari_dasha_intervals.intervals;
    if (!dashaSearch.trim()) return list;
    const q = dashaSearch.toLowerCase();
    return list.filter(
      item =>
        item.mahadasha_lord_md.toLowerCase().includes(q) ||
        item.antardasha_lord_ad.toLowerCase().includes(q) ||
        item.pratyantardasha_lord_pd.toLowerCase().includes(q) ||
        item.start_date.includes(q) ||
        item.end_date.includes(q)
    );
  }, [apiResponse, dashaSearch]);

  const dashaReferenceIntervals = useMemo((): DashaIntervalItem[] => {
    if (!apiResponse) return [];
    const dateOfBirth = apiResponse.person_profile.date_of_birth;

    // Always source the full lifetime 120-year Vimshottari timeline across all 9 Mahadashas
    const timelineTuples = apiResponse.person_id === '001ME'
      ? getFullVimshottariTimeline()
      : calculateVimshottariTimelineForProfile(apiResponse.person_profile);

    const completeIntervals: DashaEvaluationRecord[] = timelineTuples
      .filter(([, , , , endDate]) => endDate >= dateOfBirth)
      .map(([mahadasha, antardasha, pratyantardasha, startDate, endDate]) => ({
        mahadasha_lord_md: mahadasha,
        antardasha_lord_ad: antardasha,
        pratyantardasha_lord_pd: pratyantardasha,
        start_date: startDate,
        end_date: endDate,
        notes: null,
        evaluation_rating: null
      }));

    return completeIntervals.map((period, index) => ({
      sequence_index: index + 1,
      ...period,
      full_lord_hierarchy: `${period.mahadasha_lord_md} MD > ${period.antardasha_lord_ad} AD > ${period.pratyantardasha_lord_pd} PD`,
      duration_days: Math.round((new Date(period.end_date).getTime() - new Date(period.start_date).getTime()) / (1000 * 60 * 60 * 24))
    }));
  }, [apiResponse]);

  const updateDashaEvaluation = (period: DashaIntervalItem, updates: Partial<DashaEvaluationRecord>) => {
    if (!apiResponse) return;
    const key = getDashaEvaluationKey(apiResponse.person_id, period);
    setDashaEvaluations(previous => ({
      ...previous,
      [key]: { ...period, ...previous[key], ...updates }
    }));
    setDashaSaveStates(previous => ({ ...previous, [key]: 'dirty' }));
    setDashaSaveErrors(previous => ({ ...previous, [key]: 'Unsaved changes' }));
  };

  const handleAntardashaToggle = async (mahadashaLord: string, antardashaLord: string) => {
    try {
      const pds = await fetchDashaPds(apiBaseUrl, dashaPersonId, mahadashaLord, antardashaLord);
      if (pds && pds.length > 0) {
        setDashaEvaluations(previous => {
          const updated = { ...previous };
          for (const pd of pds) {
            const k = getDashaEvaluationKey(dashaPersonId, pd);
            if (pd.notes || pd.evaluation_rating !== null || !updated[k]) {
              updated[k] = { ...updated[k], ...pd };
            }
          }
          return updated;
        });
      }
    } catch {}
  };

  const handleSaveDashaEvaluation = async (period: DashaIntervalItem) => {
    if (!apiResponse) return;
    const key = getDashaEvaluationKey(apiResponse.person_id, period);
    const evaluation = dashaEvaluations[key] ?? period;
    setDashaSaveStates(previous => ({ ...previous, [key]: 'saving' }));
    setDashaSaveErrors(previous => ({ ...previous, [key]: '' }));

    try {
      const saved = await saveDashaEvaluation(apiBaseUrl, apiResponse.person_id, evaluation);
      const savedRecord = { ...evaluation, ...saved };
      setDashaEvaluations(previous => ({ ...previous, [key]: savedRecord }));
      setDashaDatabaseRecords(previous => {
        const index = previous.findIndex(record => getDashaEvaluationKey(apiResponse.person_id, record) === key);
        if (index < 0) return [...previous, savedRecord];
        return previous.map((record, recordIndex) => recordIndex === index ? savedRecord : record);
      });
      setDashaSaveStates(previous => ({ ...previous, [key]: 'saved' }));
    } catch (error: any) {
      setDashaSaveStates(previous => ({ ...previous, [key]: 'error' }));
      setDashaSaveErrors(previous => ({ ...previous, [key]: error.message || 'Could not save this PD note.' }));
    }
  };

  const dashaTree = useMemo(() => {
    const groups: Array<{
      lord: string;
      startDate: string;
      endDate: string;
      antardashas: Array<{
        lord: string;
        startDate: string;
        endDate: string;
        intervals: DashaIntervalItem[];
      }>;
    }> = [];

    for (const interval of dashaReferenceIntervals) {
      let mahadasha = groups[groups.length - 1];
      if (!mahadasha || mahadasha.lord !== interval.mahadasha_lord_md) {
        mahadasha = {
          lord: interval.mahadasha_lord_md,
          startDate: interval.start_date,
          endDate: interval.end_date,
          antardashas: []
        };
        groups.push(mahadasha);
      }

      let antardasha = mahadasha.antardashas[mahadasha.antardashas.length - 1];
      if (!antardasha || antardasha.lord !== interval.antardasha_lord_ad) {
        antardasha = {
          lord: interval.antardasha_lord_ad,
          startDate: interval.start_date,
          endDate: interval.end_date,
          intervals: []
        };
        mahadasha.antardashas.push(antardasha);
      }

      mahadasha.endDate = interval.end_date;
      antardasha.endDate = interval.end_date;
      antardasha.intervals.push(interval);
    }

    return groups;
  }, [dashaReferenceIntervals]);

  const jsonString = useMemo(() => {
    return apiResponse ? JSON.stringify(apiResponse, null, 2) : '';
  }, [apiResponse]);

  const llmMarkdownString = useMemo(() => {
    return apiResponse ? generateLlmMarkdown(apiResponse) : '';
  }, [apiResponse]);

  const llmTokenEst = useMemo(() => Math.round(llmMarkdownString.length / 4), [llmMarkdownString]);
  const jsonTokenEst = useMemo(() => Math.round(jsonString.length / 4), [jsonString]);

  const displayBaseUrl = apiBaseUrl.trim().replace(/\/+$/, '') || (typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000');

  const curlCommand = `curl -X POST ${displayBaseUrl}/api/horoscope/query \\
  -H "Content-Type: application/json" \\
  -d '{
    "person_id": "${apiPersonId}",
    "start_date": "${apiStartDate}",
    "end_date": "${apiEndDate}"
  }'`;

  const curlMarkdownCommand = `curl -X POST "${displayBaseUrl}/api/horoscope/query?format=llm_markdown" \\
  -H "Content-Type: application/json" \\
  -d '{
    "person_id": "${apiPersonId}",
    "start_date": "${apiStartDate}",
    "end_date": "${apiEndDate}",
    "format": "llm_markdown"
  }'`;

  const pythonClientCode = `import requests
import json

# Request Model 2 REST API endpoint (Default Full JSON with All Details)
url = "${displayBaseUrl}/api/horoscope/query"
payload = {
    "person_id": "${apiPersonId}",
    "start_date": "${apiStartDate}",  # e.g. "January 1998" or "1998-01-01"
    "end_date": "${apiEndDate}"       # e.g. "January 2020" or "2020-01-31"
}

response = requests.post(url, json=payload)
data = response.json()

print(f"Unique Tag:    {data['unique_response_id']}")
print(f"Total PDs:     {data['vimshottari_dasha_intervals']['total_intervals_count']} intervals found")
`;

  const pythonMarkdownClientCode = `import requests

# Request Option B: High-Density LLM Markdown (Strictly Sanitized - Zero PII)
url = "${displayBaseUrl}/api/horoscope/query"
payload = {
    "person_id": "${apiPersonId}",
    "start_date": "${apiStartDate}",
    "end_date": "${apiEndDate}",
    "format": "llm_markdown"   # Automatically strips name, age, DOB, POB, and Tamil text
}

response = requests.post(url, json=payload)
prompt_markdown = response.text  # Direct Markdown text ready to inject into LLM system/user prompt!

print(f"Prompt Size: {len(prompt_markdown)} characters (~{len(prompt_markdown)//4} tokens)")
print(prompt_markdown[:400])

# Ready to pass to Google Gemini or Anthropic Claude:
# gemini_response = client.models.generate_content(
#     model="gemini-3.8-flash",
#     contents=[f"Astrological Data:\\n{prompt_markdown}\\n\\nTask: Analyze career & financial triggers between 2005 and 2010."]
# )
`;

  return (
    <div className="space-y-6">
      {/* Quick Section View Controls for SAP Query Studio */}
      <div className="glass-panel flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-2xl text-xs">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-slate-600 dark:text-slate-300 font-semibold flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
            <span>SAP Query Studio Sections:</span>
          </span>
          <button
            onClick={() => setExpandQueryParams(!expandQueryParams)}
            className={`px-2.5 py-1 rounded-lg text-xs font-medium transition cursor-pointer flex items-center gap-1.5 ${
              expandQueryParams
                ? 'bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-600/40 dark:border-amber-500/40 font-bold'
                : 'glass-control text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <span>1. Query Parameters</span>
            {expandQueryParams ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>
          <button
            onClick={() => setExpandResponseStudio(!expandResponseStudio)}
            className={`px-2.5 py-1 rounded-lg text-xs font-medium transition cursor-pointer flex items-center gap-1.5 ${
              expandResponseStudio
                ? 'bg-cyan-500/20 text-cyan-800 dark:text-cyan-300 border border-cyan-600/40 dark:border-cyan-500/40 font-bold'
                : 'glass-control text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <span>2. Response Studio</span>
            {expandResponseStudio ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>
          <button
            onClick={() => setExpandDashaReference(!expandDashaReference)}
            className={`px-2.5 py-1 rounded-lg text-xs font-medium transition cursor-pointer flex items-center gap-1.5 ${
              expandDashaReference
                ? 'bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border border-emerald-600/40 dark:border-emerald-500/40 font-bold'
                : 'glass-control text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <span>3. Dasha Reference</span>
            {expandDashaReference ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>
        </div>
      </div>

      {/* SECTION 1: Query Parameters & REST Connection Form */}
      <div className="glass-panel rounded-2xl overflow-hidden transition-all">
        <div
          onClick={() => setExpandQueryParams(!expandQueryParams)}
          className="glass-header-slab p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3 cursor-pointer select-none"
        >
          <div className="flex items-center gap-2.5">
            <div className="glass-control w-8 h-8 rounded-lg flex items-center justify-center text-amber-700 dark:text-amber-400">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-bold text-slate-900 dark:text-white">1. Execute REST API Query (`/api/horoscope/query`)</span>
                {!expandQueryParams && (
                  <span className="glass-control text-xs font-mono font-bold text-amber-800 dark:text-amber-300 px-2 py-0.5 rounded">
                    ID: {apiPersonId} &bull; {apiStartDate} &rarr; {apiEndDate}
                  </span>
                )}
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-400">
                Enter dates as <code className="text-slate-800 dark:text-slate-200 font-semibold">YYYY-MM-DD</code> (for example, <code className="text-slate-800 dark:text-slate-200 font-semibold">2026-01-01</code>). Defaults to the current month.
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5" onClick={(e) => e.stopPropagation()}>
            {backendStatus?.ok ? (
              <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-600/30 dark:border-emerald-500/30">
                <Wifi className="w-3 h-3" />
                Live Server Online
              </span>
            ) : (
              <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-600/30 dark:border-amber-500/30" title="Runs natively on port 3000 via npm run dev">
                <WifiOff className="w-3 h-3" />
                Simulation Ready
              </span>
            )}
            <button
              onClick={() => setExpandQueryParams(!expandQueryParams)}
              className="glass-control p-1.5 rounded-lg text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white transition cursor-pointer"
              title={expandQueryParams ? "Minimize Section 1" : "Expand Section 1"}
            >
              {expandQueryParams ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {expandQueryParams && (
          <div className="p-4 sm:p-5 space-y-4">

        {/* Live Backend Connection Bar */}
        <div className="glass-subpanel p-3 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-slate-700 dark:text-slate-300 font-semibold flex items-center gap-1.5">
              <Server className="w-3.5 h-3.5 text-indigo-700 dark:text-indigo-400" /> REST API Server:
            </span>
            <input
              type="text"
              value={apiBaseUrl}
              onChange={e => setApiBaseUrl(e.target.value)}
              placeholder="Same-Origin :3000 (/api)"
              className="glass-control rounded-lg px-2.5 py-1 text-slate-900 dark:text-slate-100 font-mono text-xs w-56 focus:outline-none focus:border-amber-400"
            />
            <button
              type="button"
              onClick={() => testBackendConnection()}
              disabled={pinging}
              className="glass-control inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white text-xs transition disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${pinging ? 'animate-spin' : ''}`} />
              Test Ping
            </button>
          </div>

          <div className="flex items-center gap-2">
            {backendStatus?.ok ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-600/30 dark:border-emerald-500/30 shadow-sm">
                <Wifi className="w-3.5 h-3.5" />
                Unified Server Online ({backendStatus.latencyMs}ms)
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-600/30 dark:border-amber-500/30" title="Run 'npm run dev' (runs UI + REST API on port 3000)">
                <WifiOff className="w-3.5 h-3.5" />
                REST Server Offline
              </span>
            )}
          </div>
        </div>

        {/* Output Format Switcher */}
        <div className="glass-subpanel flex flex-wrap items-center justify-between gap-3 p-2.5 rounded-xl">
          <div className="text-xs text-slate-700 dark:text-slate-300 font-semibold flex items-center gap-1.5">
            <Activity className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
            Query Output Mode:
          </div>
          <div className="glass-segmented flex items-center gap-1.5 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => {
                setOutputFormat('full');
                setActiveSubTab('json');
              }}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                outputFormat === 'full'
                  ? 'glass-nav-active text-white dark:text-amber-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              Default Full JSON (Everything)
            </button>
            <button
              type="button"
              onClick={() => {
                setOutputFormat('llm_markdown');
                setActiveSubTab('markdown');
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                outputFormat === 'llm_markdown'
                  ? 'glass-btn-primary text-slate-950 shadow-sm font-bold'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              <Sparkles className="w-3 h-3" />
              Option B: LLM Markdown (Zero PII)
            </button>
          </div>
        </div>

        {/* Input fields */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              1. Person ID (Unique Identifier)
            </label>
            <input
              type="text"
              value={apiPersonId}
              onChange={e => setApiPersonId(e.target.value)}
              placeholder="e.g. 001ME"
              className="glass-control w-full px-3.5 py-2 rounded-xl text-sm text-amber-800 dark:text-amber-300 font-mono font-bold focus:outline-none focus:border-amber-400 transition"
            />
            <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 block">Registration ID from PDF footer</span>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              2. Timeline Start Date
            </label>
            <input
              type="text"
              value={apiStartDate}
              onChange={e => setApiStartDate(e.target.value)}
              placeholder="YYYY-MM-DD (e.g. 2026-01-01)"
              className="glass-control w-full px-3.5 py-2 rounded-xl text-sm text-cyan-800 dark:text-cyan-300 font-mono focus:outline-none focus:border-cyan-400 transition"
            />
            <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 block">Normalized to: {normalizeDateString(apiStartDate, false)}</span>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              3. Timeline End Date
            </label>
            <input
              type="text"
              value={apiEndDate}
              onChange={e => setApiEndDate(e.target.value)}
              placeholder="YYYY-MM-DD (e.g. 2026-01-31)"
              className="glass-control w-full px-3.5 py-2 rounded-xl text-sm text-rose-800 dark:text-rose-300 font-mono focus:outline-none focus:border-rose-400 transition"
            />
            <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 block">Normalized to: {normalizeDateString(apiEndDate, true)}</span>
          </div>
        </div>

        {/* Quick Presets & Run Action */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-slate-600 dark:text-slate-400 mr-1 flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" /> Presets:
            </span>
            <button
              onClick={() => {
                const range = getCurrentMonthDateRange();
                void applyPreset(range.startDate, range.endDate);
              }}
              className="px-2.5 py-1 rounded-lg text-xs bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-800 dark:text-emerald-300 border border-emerald-600/35 dark:border-emerald-500/35 font-semibold transition cursor-pointer"
            >
              Current Month
            </button>
            <button
              onClick={() => void applyPreset('2026-01-01', '2026-10-31')}
              className="glass-control px-2.5 py-1 rounded-lg text-xs text-cyan-800 dark:text-cyan-300 font-semibold transition cursor-pointer"
            >
              Jan-Oct 2026
            </button>
            <button
              onClick={() => applyPreset('January 1998', 'January 2020')}
              className="glass-control px-2.5 py-1 rounded-lg text-xs text-amber-800 dark:text-amber-300 font-semibold transition cursor-pointer"
            >
              Historical: 1998-2020
            </button>
            <button
              onClick={() => applyPreset('2000-01-01', '2005-12-31')}
              className="glass-control px-2.5 py-1 rounded-lg text-xs text-slate-700 dark:text-slate-300 font-medium transition cursor-pointer"
            >
              2000 - 2005
            </button>
            <button
              onClick={() => applyPreset('2026-09-01', '2027-09-01')}
              className="glass-control px-2.5 py-1 rounded-lg text-xs text-slate-700 dark:text-slate-300 font-medium transition cursor-pointer"
            >
              Current Year (2026 - 2027)
            </button>
            <button
              onClick={() => applyPreset('1976-01-26', '1989-04-02')}
              className="glass-control px-2.5 py-1 rounded-lg text-xs text-slate-700 dark:text-slate-300 font-medium transition cursor-pointer"
            >
              Saturn Mahadasha (1976 - 1989)
            </button>
            <button
              onClick={() => applyPreset('1976-01-26', '2090-04-02')}
              className="glass-control px-2.5 py-1 rounded-lg text-xs text-slate-700 dark:text-slate-300 font-medium transition cursor-pointer"
            >
              Full Lifetime (1976 - 2090)
            </button>
          </div>

          <button
            onClick={handleRunQuery}
            disabled={loading}
            className="glass-btn-primary inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-xs text-slate-950 transition disabled:opacity-50 cursor-pointer"
          >
            {loading ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                Querying REST Engine...
              </>
            ) : (
              <>
                <Play className="w-4 h-4 fill-current" />
                Send API Query &amp; Persist in DB
              </>
            )}
          </button>
        </div>

        {/* Diagnostic Troubleshooting Card when live server could not be reached */}
        {lastFetchMeta?.source === 'fallback_simulator' && (
          <div className="glass-subpanel border-amber-600/40 dark:border-amber-500/40 rounded-xl p-4 text-xs text-amber-900 dark:text-amber-200 space-y-3">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-amber-700 dark:text-amber-400 flex-shrink-0 mt-0.5" />
              <div>
                <strong className="text-slate-900 dark:text-white block mb-1">
                  Browser Cannot Reach REST Server ({apiBaseUrl || 'Same-Origin :3000'})
                </strong>
                <p className="text-slate-700 dark:text-slate-300 leading-relaxed font-mono text-[11px]">
                  {lastFetchMeta.error}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-amber-600/20 dark:border-amber-500/20">
              <span className="text-slate-600 dark:text-slate-400 font-semibold">1-Click Quick Solutions:</span>
              <button
                type="button"
                onClick={() => {
                  setApiBaseUrl('');
                  testBackendConnection('');
                }}
                className="glass-control px-2.5 py-1 rounded-lg text-emerald-800 dark:text-emerald-300 transition font-mono cursor-pointer"
              >
                Use Same-Origin :3000 (/api)
              </button>
              <button
                type="button"
                onClick={() => {
                  setApiBaseUrl('http://127.0.0.1:3000');
                  testBackendConnection('http://127.0.0.1:3000');
                }}
                className="glass-control px-2.5 py-1 rounded-lg text-cyan-800 dark:text-cyan-300 transition font-mono cursor-pointer"
              >
                Use 127.0.0.1:3000 (IPv4)
              </button>
              <button
                type="button"
                onClick={() => {
                  setApiBaseUrl('http://localhost:3000');
                  testBackendConnection('http://localhost:3000');
                }}
                className="glass-control px-2.5 py-1 rounded-lg text-slate-700 dark:text-slate-300 transition font-mono cursor-pointer"
              >
                Use localhost:3000
              </button>
            </div>

            <div className="glass-subpanel text-[11px] text-slate-600 dark:text-slate-300 p-2.5 rounded-lg">
              💡 <strong>Native Single-Port Architecture:</strong>
              <ul className="list-disc list-inside mt-1 space-y-0.5 text-slate-700 dark:text-slate-300">
                <li>Leave the REST API Server field empty to call same-origin <code className="text-emerald-700 dark:text-emerald-300 font-semibold">/api/*</code> natively on port 3000 (works over HTTPS cloud URLs and localhost).</li>
                <li>When running locally, start everything in one command with <code className="text-amber-700 dark:text-amber-400 font-semibold">npm run dev</code> on <strong className="text-amber-800 dark:text-amber-300">http://localhost:3000</strong>.</li>
              </ul>
            </div>
          </div>
        )}
          </div>
        )}
      </div>

      {/* SECTION 2: Query Response Header & Metadata & Sub-Tab Data Visualizer */}
      {apiResponse && (
        <div className="glass-panel rounded-2xl overflow-hidden transition-all">
          <div
            onClick={() => setExpandResponseStudio(!expandResponseStudio)}
            className="glass-header-slab p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-4 cursor-pointer select-none"
          >
            <div className="flex items-center gap-2.5">
              <div className="glass-control w-8 h-8 rounded-lg flex items-center justify-center text-cyan-700 dark:text-cyan-400">
                <Code2 className="w-4 h-4" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-bold text-slate-900 dark:text-white">2. Query Response &amp; Interactive Analytics Studio</span>
                  <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 text-xs font-mono font-bold border border-emerald-600/30 dark:border-emerald-500/30">
                    HTTP 200 OK
                  </span>
                  <span className="glass-control text-xs font-mono font-bold text-amber-800 dark:text-amber-300 px-2 py-0.5 rounded">
                    {apiResponse.unique_response_id}
                  </span>
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  Vimshottari Dasha intervals, Natal D1/D9 houses, 9-Graha Gochara transits, LLM Markdown, and full JSON payload.
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2.5" onClick={(e) => e.stopPropagation()}>
              <button
                onClick={() => copyToClipboard(jsonString, 'json_resp')}
                className="glass-control inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white transition cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                {copied === 'json_resp' ? 'Copied!' : 'Copy'}
              </button>
              <button
                onClick={() =>
                  downloadFile(
                    `${apiResponse.unique_response_id}.json`,
                    jsonString,
                    'application/json'
                  )
                }
                className="glass-control inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white transition cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-cyan-700 dark:text-cyan-400" />
                Download
              </button>
              <button
                onClick={() => setExpandResponseStudio(!expandResponseStudio)}
                className="glass-control p-1.5 rounded-lg text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white transition cursor-pointer"
                title={expandResponseStudio ? "Minimize Section 2" : "Expand Section 2"}
              >
                {expandResponseStudio ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {expandResponseStudio && (
            <div className="p-4 sm:p-5 space-y-4">

          {/* Sub-tab Navigation */}
          <div className="glass-segmented flex flex-wrap gap-1 p-1 rounded-xl">
            {[
              {
                id: 'timeline',
                label: `Vimshottari Dasha Intervals (${apiResponse.vimshottari_dasha_intervals.total_intervals_count})`,
                icon: Calendar
              },
              {
                id: 'natal',
                label: `Natal Placements (D1 & D9 Houses)`,
                icon: Compass
              },
              {
                id: 'transit',
                label: `Transit Ephemeris (9 Grahas Gochara)`,
                icon: Globe
              },
              {
                id: 'markdown',
                label: `🤖 LLM Markdown (Option B - Zero PII)`,
                icon: Sparkles
              },
              {
                id: 'json',
                label: `Full JSON Response Payload`,
                icon: Code2
              },
              {
                id: 'clients',
                label: `cURL & Python Client Snippets`,
                icon: Terminal
              },
            ].map(tab => {
              const Icon = tab.icon;
              const isActive = activeSubTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveSubTab(tab.id as any)}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    isActive
                      ? 'glass-btn-primary text-slate-950 font-bold shadow-md'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* SUB-TAB 1: TIMELINE INTERVALS (MD > AD > PD) */}
          {activeSubTab === 'timeline' && (
            <div className="glass-subpanel rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-slate-300/60 dark:border-white/10">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                    Granular Vimshottari Timeline Intervals (PD / Anthara Level)
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                    Request window: <strong className="text-slate-800 dark:text-slate-200">{apiResponse.requested_timeline.start_date}</strong> to{' '}
                    <strong className="text-slate-800 dark:text-slate-200">{apiResponse.requested_timeline.end_date}</strong>. Every matching PD interval is included sequentially.
                  </p>
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-500 dark:text-slate-400" />
                  <input
                    type="text"
                    placeholder="Search lord or date..."
                    value={dashaSearch}
                    onChange={e => setDashaSearch(e.target.value)}
                    className="glass-control pl-8 pr-3 py-1.5 rounded-lg text-xs text-slate-900 dark:text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-400"
                  />
                </div>
              </div>

              {filteredIntervals.length === 0 ? (
                <div className="text-center py-12 text-slate-600 dark:text-slate-400 text-xs">
                  No intervals found for this search or timeline range.
                </div>
              ) : (
                <div className="glass-table-wrap rounded-xl overflow-x-auto max-h-[550px] overflow-y-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="glass-thead text-slate-700 dark:text-slate-300 font-mono text-[11px] uppercase sticky top-0 z-10">
                      <tr>
                        <th className="py-2.5 px-3 text-center">#</th>
                        <th className="py-2.5 px-3">Mahadasha (MD)</th>
                        <th className="py-2.5 px-3">Antardasha (AD / Bukthi)</th>
                        <th className="py-2.5 px-3">Pratyantardasha (PD / Anthara)</th>
                        <th className="py-2.5 px-3">Start Date</th>
                        <th className="py-2.5 px-3">End Date</th>
                        <th className="py-2.5 px-3 text-center">Duration</th>
                        <th className="py-2.5 px-3">Hierarchy</th>
                      </tr>
                    </thead>
                    <tbody className="glass-tbody text-slate-700 dark:text-slate-300">
                      {filteredIntervals.map(item => (
                        <tr key={item.sequence_index}>
                          <td className="py-2 px-3 text-center font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {item.sequence_index}
                          </td>
                          <td className="py-2 px-3 font-bold text-amber-800 dark:text-amber-300">
                            {item.mahadasha_lord_md}
                          </td>
                          <td className="py-2 px-3 font-semibold text-slate-900 dark:text-slate-100">
                            {item.antardasha_lord_ad}
                          </td>
                          <td className="py-2 px-3 font-semibold text-purple-800 dark:text-purple-300">
                            {item.pratyantardasha_lord_pd}
                          </td>
                          <td className="py-2 px-3 font-mono tabular-nums text-cyan-700 dark:text-cyan-400">
                            {item.start_date}
                          </td>
                          <td className="py-2 px-3 font-mono tabular-nums text-rose-700 dark:text-rose-400">
                            {item.end_date}
                          </td>
                          <td className="py-2 px-3 text-center font-mono tabular-nums text-slate-600 dark:text-slate-400">
                            {item.duration_days ? `${item.duration_days}d` : '-'}
                          </td>
                          <td className="py-2 px-3 text-slate-600 dark:text-slate-400 font-mono text-[11px]">
                            {item.full_lord_hierarchy}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400 pt-2 border-t border-slate-300/60 dark:border-white/10">
                <span>Showing {filteredIntervals.length} of {apiResponse.vimshottari_dasha_intervals.total_intervals_count} intervals</span>
                <span className="font-mono text-purple-700 dark:text-purple-400">Full MD &gt; AD &gt; PD Hierarchical Tree</span>
              </div>
            </div>
          )}

          {/* SUB-TAB 2: NATAL PLACEMENTS (D1 & D9) */}
          {activeSubTab === 'natal' && (
            <div className="glass-subpanel rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between pb-3 border-b border-slate-300/60 dark:border-white/10 gap-4">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Compass className="w-4 h-4 text-cyan-700 dark:text-cyan-400" />
                    Natal Placements &amp; Relative House Numbers (Lagna = House 1)
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                    Standardized English planetary bodies, sign names, minute-precision degrees (Sputa), and retrograde flags.
                  </p>
                </div>

                <div className="glass-segmented flex items-center p-1 rounded-xl">
                  <button
                    onClick={() => setSelectedChartType('D1')}
                    className={`px-3 py-1 text-xs rounded-lg font-bold transition cursor-pointer ${
                      selectedChartType === 'D1' ? 'glass-btn-primary text-slate-950' : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                    }`}
                  >
                    D1 Rashi Chart ({apiResponse.natal_placements.D1_rashi_chart.count} bodies)
                  </button>
                  <button
                    onClick={() => setSelectedChartType('D9')}
                    className={`px-3 py-1 text-xs rounded-lg font-bold transition cursor-pointer ${
                      selectedChartType === 'D9' ? 'glass-btn-primary text-slate-950' : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                    }`}
                  >
                    D9 Navamsha Chart ({apiResponse.natal_placements.D9_navamsha_chart.count} bodies)
                  </button>
                </div>
              </div>

              {/* Table of placements */}
              <div className="glass-table-wrap rounded-xl overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="glass-thead text-slate-700 dark:text-slate-300 font-mono text-[11px] uppercase">
                    <tr>
                      <th className="py-2.5 px-3">Body Name</th>
                      <th className="py-2.5 px-3">Rashi (Sign)</th>
                      <th className="py-2.5 px-3 text-center">House (Relative to Lagna)</th>
                      <th className="py-2.5 px-3">Nakshatra (Star)</th>
                      <th className="py-2.5 px-3 text-center">Pada</th>
                      <th className="py-2.5 px-3">Degree (Sputa)</th>
                      <th className="py-2.5 px-3 text-center">Retrograde</th>
                    </tr>
                  </thead>
                  <tbody className="glass-tbody text-slate-700 dark:text-slate-300">
                    {(selectedChartType === 'D1'
                      ? apiResponse.natal_placements.D1_rashi_chart.bodies
                      : apiResponse.natal_placements.D9_navamsha_chart.bodies
                    )
                      .sort((a, b) => a.house_number - b.house_number)
                      .map(p => (
                        <tr key={p.body_name}>
                          <td className="py-2 px-3 font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                            {p.body_name === 'Lagna' && (
                              <span className="w-2 h-2 rounded-full bg-cyan-600 dark:bg-cyan-400 inline-block" />
                            )}
                            {p.body_name}
                          </td>
                          <td className="py-2 px-3 text-slate-800 dark:text-slate-200">{p.rashi_name}</td>
                          <td className="py-2 px-3 text-center font-bold text-amber-800 dark:text-amber-300 bg-amber-500/10">
                            House {p.house_number}
                          </td>
                          <td className="py-2 px-3 text-slate-700 dark:text-slate-300">
                            {p.nakshatra_name ? (
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span>{p.nakshatra_name}</span>
                                {getStarLordShort(p.nakshatra_name) && (
                                  <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-600/30 dark:border-amber-500/25">
                                    ({getStarLordShort(p.nakshatra_name)})
                                  </span>
                                )}
                              </div>
                            ) : (
                              '-'
                            )}
                          </td>
                          <td className="py-2 px-3 text-center tabular-nums text-slate-600 dark:text-slate-400">{p.pada ?? '-'}</td>
                          <td className="py-2 px-3 font-mono tabular-nums text-cyan-700 dark:text-cyan-400">{p.degree_sputa || '-'}</td>
                          <td className="py-2 px-3 text-center">
                            {p.is_retrograde ? (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-500/15 text-rose-800 dark:text-rose-300 border border-rose-600/30 dark:border-rose-500/30">
                                RETROGRADE
                              </span>
                            ) : (
                              <span className="text-slate-500 dark:text-slate-400 text-[10px]">DIRECT</span>
                            )}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* SUB-TAB: TRANSIT EPHEMERIS (GOCHARA) */}
          {activeSubTab === 'transit' && activeTransitTimeline && (
            <div className="glass-subpanel rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between pb-3 border-b border-slate-300/60 dark:border-white/10 gap-4">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Globe className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                    Ephemeris Transit Engine (Gochara Timeline for 9 Grahas)
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                    Calculated with Lahiri (Chitra Paksha) Ayanamsha. Computes sign positions, exact minute sputa, nakshatra &amp; pada,
                    and houses relative to both Natal Lagna and Natal Janma Rashi.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="glass-segmented flex flex-wrap items-center p-1 rounded-xl text-xs gap-1">
                    <button
                      onClick={() => setTransitViewMode('timeline_events')}
                      className={`px-3 py-1 rounded-lg font-semibold transition cursor-pointer ${
                        transitViewMode === 'timeline_events' ? 'bg-emerald-600 text-white font-bold shadow-sm' : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                      }`}
                    >
                      Sign Ingress Events ({activeTransitTimeline.major_transits_timeline_count})
                    </button>
                    <button
                      onClick={() => setTransitViewMode('saturn_tracker')}
                      className={`px-3 py-1 rounded-lg font-semibold transition cursor-pointer ${
                        transitViewMode === 'saturn_tracker' ? 'glass-btn-primary text-slate-950 font-bold' : 'text-amber-800 dark:text-amber-300 hover:text-slate-950 dark:hover:text-white'
                      }`}
                    >
                      🪐 Saturn (Sani) Tracker (~2.5 yrs/sign)
                    </button>
                    <button
                      onClick={() => setTransitViewMode('snapshot_start')}
                      className={`px-3 py-1 rounded-lg font-semibold transition cursor-pointer ${
                        transitViewMode === 'snapshot_start' ? 'glass-nav-active text-white' : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                      }`}
                    >
                      Start Snapshot ({apiResponse.requested_timeline.start_date})
                    </button>
                    <button
                      onClick={() => setTransitViewMode('snapshot_end')}
                      className={`px-3 py-1 rounded-lg font-semibold transition cursor-pointer ${
                        transitViewMode === 'snapshot_end' ? 'glass-nav-active text-white' : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                      }`}
                    >
                      End Snapshot ({apiResponse.requested_timeline.end_date})
                    </button>
                  </div>
                </div>
              </div>

              {/* Native's Reference Banner */}
              <div className="glass-subpanel p-4 rounded-xl space-y-2">
                <div className="flex flex-wrap items-center justify-between text-xs gap-3">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">Native&apos;s Baseline Reference:</span>
                    <span className="px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-800 dark:text-cyan-300 border border-cyan-600/30 dark:border-cyan-500/30 font-bold">
                      Lagna: {activeTransitTimeline.natal_reference.natal_lagna_sign}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-800 dark:text-rose-300 border border-rose-600/30 dark:border-rose-500/30 font-bold">
                      Janma Rashi: {activeTransitTimeline.natal_reference.natal_rashi_sign}
                    </span>
                  </div>
                  <div className="text-[11px] text-amber-800 dark:text-amber-300 font-mono">
                    Relative House Rule: ((Transit Sign - Baseline Sign) % 12) + 1
                  </div>
                </div>

                <div className="glass-control text-[11px] text-slate-700 dark:text-slate-300 p-2.5 rounded-lg leading-relaxed">
                  💡 <strong className="text-slate-900 dark:text-white">User Specification Verified:</strong> When <strong>Jupiter (Guru)</strong> transits{' '}
                  <strong className="text-amber-800 dark:text-amber-300">Katakam (Cancer / Karka)</strong>, the engine calculates it as{' '}
                  <span className="text-cyan-700 dark:text-cyan-400 font-bold">8th House (Ashtama)</span> from native&apos;s Dhanus Lagna, and{' '}
                  <span className="text-rose-700 dark:text-rose-400 font-bold">9th House (Bhagya)</span> from native&apos;s Vrischigam Moon sign.
                  Each and every Graha is calculated with both perspectives simultaneously!
                </div>
              </div>

              {/* Graha Interactive Filter Bar & Controls */}
              <div className="glass-subpanel p-4 rounded-xl space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h5 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200 flex items-center gap-2">
                      <Compass className="w-4 h-4 text-amber-700 dark:text-amber-400" />
                      Planetary Transit Paths &amp; Orbit Progressions ({apiResponse.requested_timeline.start_date} → {apiResponse.requested_timeline.end_date})
                    </h5>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                      Visual path for each planet across your requested timeline. Click any graha to filter both the paths and timeline events table simultaneously:
                    </p>
                    <div className="flex flex-wrap items-center gap-3 mt-2 text-[10px]">
                      <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                        <span className="glass-control w-3 h-3 rounded inline-block" />
                        <span>Direct / Normal Motion (நேர்கதி)</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-purple-800 dark:text-purple-200 font-semibold">
                        <span className="w-3 h-3 rounded bg-purple-500/30 border border-purple-500 inline-block" />
                        <span>℞ Retrograde / Vakra Motion (வக்ரம் — Shaded Light Purple for All 9 Grahas)</span>
                      </span>
                    </div>
                  </div>
                  <div className="relative min-w-[200px]">
                    <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-500 dark:text-slate-400" />
                    <input
                      type="text"
                      placeholder="Filter planet or sign..."
                      value={transitSearch}
                      onChange={e => setTransitSearch(e.target.value)}
                      className="glass-control w-full pl-8 pr-3 py-1 rounded-lg text-xs text-slate-900 dark:text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-400"
                    />
                  </div>
                </div>

                {/* Quick Graha Filter Pills */}
                <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-300/60 dark:border-white/10">
                  {[
                    { key: 'all', label: 'All 9 Grahas (9 கிரகங்கள்)', icon: '🌟' },
                    { key: 'Saturn', label: 'Saturn (சனி)', icon: '🪐' },
                    { key: 'Jupiter', label: 'Jupiter (குரு)', icon: '⭐' },
                    { key: 'Rahu', label: 'Rahu (ராகு)', icon: '🐉' },
                    { key: 'Ketu', label: 'Ketu (கேது)', icon: '☄️' },
                    { key: 'Mars', label: 'Mars (செவ்வாய்)', icon: '🔴' },
                    { key: 'Sun', label: 'Sun (சூரியன்)', icon: '☀️' },
                    { key: 'Venus', label: 'Venus (சுக்கிரன்)', icon: '✨' },
                    { key: 'Mercury', label: 'Mercury (புதன்)', icon: '🟢' },
                    { key: 'Moon', label: 'Moon (சந்திரன்)', icon: '🌙' },
                  ].map(tab => {
                    const isSelected = selectedGrahaFilter === tab.key;
                    return (
                      <button
                        key={tab.key}
                        onClick={() => setSelectedGrahaFilter(tab.key)}
                        className={`flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                          isSelected
                            ? 'glass-btn-primary text-slate-950 shadow font-bold'
                            : 'glass-control text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                        }`}
                      >
                        <span>{tab.icon}</span>
                        <span>{tab.label}</span>
                      </button>
                    );
                  })}
                  {selectedGrahaFilter !== 'all' && (
                    <button
                      onClick={() => {
                        setSelectedGrahaFilter('all');
                        setTransitSearch('');
                      }}
                      className="ml-auto text-[11px] text-amber-700 dark:text-amber-400 hover:text-amber-900 dark:hover:text-amber-300 underline font-mono cursor-pointer"
                    >
                      Reset Filter
                    </button>
                  )}
                </div>
              </div>

              {/* Dynamic Path Illustrations for All (or Filtered) Grahas */}
              {(() => {
                const ALL_GRAHAS_META = [
                  { key: 'Saturn', name: 'Saturn (Sani / சனி)', icon: '🪐', speed: '~2.5 yrs / sign', border: 'border-amber-500/35', headerColor: 'text-amber-700 dark:text-amber-400' },
                  { key: 'Jupiter', name: 'Jupiter (Guru / குரு)', icon: '⭐', speed: '~1 yr / sign', border: 'border-yellow-600/35 dark:border-yellow-500/35', headerColor: 'text-amber-700 dark:text-yellow-400' },
                  { key: 'Rahu', name: 'Rahu (ராகு)', icon: '🐉', speed: '~1.5 yrs / sign (Rx)', border: 'border-purple-500/35', headerColor: 'text-purple-700 dark:text-purple-400' },
                  { key: 'Ketu', name: 'Ketu (கேது)', icon: '☄️', speed: '~1.5 yrs / sign (Rx)', border: 'border-rose-500/35', headerColor: 'text-rose-700 dark:text-rose-400' },
                  { key: 'Mars', name: 'Mars (Sevvai / செவ்வாய்)', icon: '🔴', speed: '~45 days / sign', border: 'border-red-500/35', headerColor: 'text-red-700 dark:text-red-400' },
                  { key: 'Sun', name: 'Sun (Surya / சூரியன்)', icon: '☀️', speed: '~30 days / sign', border: 'border-orange-500/35', headerColor: 'text-orange-700 dark:text-orange-400' },
                  { key: 'Venus', name: 'Venus (Sukra / சுக்கிரன்)', icon: '✨', speed: '~30 days / sign', border: 'border-emerald-500/35', headerColor: 'text-emerald-700 dark:text-emerald-400' },
                  { key: 'Mercury', name: 'Mercury (Budha / புதன்)', icon: '🟢', speed: '~25 days / sign', border: 'border-green-500/35', headerColor: 'text-green-700 dark:text-green-400' },
                  { key: 'Moon', name: 'Moon (Chandra / சந்திரன்)', icon: '🌙', speed: '~2.25 days / sign', border: 'border-cyan-500/35', headerColor: 'text-cyan-700 dark:text-cyan-400' },
                ];

                const matchingGrahas = ALL_GRAHAS_META.filter(g => {
                  const matchesPill = selectedGrahaFilter === 'all' || g.key.toLowerCase() === selectedGrahaFilter.toLowerCase();
                  const matchesSearch = !transitSearch.trim() ||
                    g.name.toLowerCase().includes(transitSearch.toLowerCase()) ||
                    g.key.toLowerCase().includes(transitSearch.toLowerCase()) ||
                    activeTransitTimeline.major_transits_timeline.some(ev =>
                      ev.graha_name.toLowerCase().includes(g.key.toLowerCase()) &&
                      (ev.transit_rashi_name.toLowerCase().includes(transitSearch.toLowerCase()) ||
                        ev.start_date.includes(transitSearch) ||
                        ev.end_date.includes(transitSearch))
                    );
                  return matchesPill && matchesSearch;
                });

                if (matchingGrahas.length === 0) {
                  return (
                    <div className="glass-subpanel p-4 rounded-xl text-center text-xs text-slate-600 dark:text-slate-400">
                      No planetary paths match filter &ldquo;{selectedGrahaFilter !== 'all' ? selectedGrahaFilter : transitSearch}&rdquo;.
                      <button
                        onClick={() => {
                          setSelectedGrahaFilter('all');
                          setTransitSearch('');
                        }}
                        className="ml-2 underline text-amber-700 dark:text-amber-400 cursor-pointer"
                      >
                        Reset filters
                      </button>
                    </div>
                  );
                }

                return (
                  <div className="space-y-3">
                    {matchingGrahas.map(g => {
                      const planetIngresses = [...activeTransitTimeline.major_transits_timeline]
                        .filter(ev => ev.graha_name.toLowerCase().includes(g.key.toLowerCase()))
                        .sort((a, b) => a.start_date.localeCompare(b.start_date) || a.end_date.localeCompare(b.end_date));

                      const hasRetrogradePhase = planetIngresses.some(ev => ev.is_retrograde);
                      const transitions = planetIngresses.slice(1).map((nextEv, idx) => ({
                        prev: planetIngresses[idx],
                        next: nextEv,
                        isSameSignMotionChange:
                          nextEv.transit_rashi_name === planetIngresses[idx].transit_rashi_name &&
                          nextEv.is_retrograde !== planetIngresses[idx].is_retrograde,
                      }));

                      return (
                        <div
                          key={g.key}
                          className={`glass-subpanel p-3.5 rounded-xl border ${hasRetrogradePhase ? 'border-purple-500/45' : g.border} space-y-2.5 transition`}
                        >
                          <div className="flex flex-wrap items-center justify-between text-xs gap-2">
                            <div className="flex items-center gap-2">
                              <span className="text-base">{g.icon}</span>
                              <span className={`font-bold ${g.headerColor}`}>{g.name} Path:</span>
                              <span className="text-[11px] text-slate-600 dark:text-slate-400 font-mono">
                                ({g.speed})
                              </span>
                              {hasRetrogradePhase && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-purple-500/20 text-purple-800 dark:text-purple-200 border border-purple-500/45">
                                  ℞ Retrograde Window
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="glass-control text-[11px] px-2 py-0.5 rounded text-slate-700 dark:text-slate-300 font-mono">
                                {planetIngresses.length} Transit Phase{planetIngresses.length > 1 ? 's' : ''} in Query
                              </span>
                              <button
                                onClick={() => setSelectedGrahaFilter(selectedGrahaFilter === g.key ? 'all' : g.key)}
                                className={`text-[10px] px-2 py-0.5 rounded font-semibold transition cursor-pointer ${
                                  selectedGrahaFilter === g.key
                                    ? 'glass-btn-primary text-slate-950 font-bold'
                                    : 'glass-control text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                                }`}
                              >
                                {selectedGrahaFilter === g.key ? 'Showing Only' : 'Isolate'}
                              </button>
                            </div>
                          </div>

                          {/* Horizontal Path Breadcrumbs */}
                          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
                            {planetIngresses.map((ev, i, arr) => {
                              const isRetro = Boolean(ev.is_retrograde);
                              const nextIsRetro = i < arr.length - 1 && Boolean(arr[i + 1].is_retrograde);
                              return (
                                <React.Fragment key={i}>
                                  <div
                                    className={`flex-shrink-0 px-3 py-2 rounded-xl text-center transition border ${
                                      isRetro
                                        ? 'bg-purple-500/15 border-purple-500/50 dark:border-purple-400/60'
                                        : 'glass-control hover:border-amber-500/60'
                                    }`}
                                    title={`${ev.graha_name} in ${ev.transit_rashi_name} (${ev.start_date} to ${ev.end_date}) — ${isRetro ? 'RETROGRADE (வக்ரம்)' : 'Direct (நேர்கதி)'}`}
                                  >
                                    <div className="flex items-center justify-center gap-1.5 mb-0.5">
                                      {isRetro ? (
                                        <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wide bg-purple-500/25 text-purple-900 dark:text-purple-100 border border-purple-500/50 dark:border-purple-300/60">
                                          ℞ Retrograde (வக்ரம்)
                                        </span>
                                      ) : (
                                        <span className="glass-control px-1.5 py-0.5 rounded text-[9px] font-semibold uppercase tracking-wide text-slate-700 dark:text-slate-300">
                                          Direct (நேர்கதி)
                                        </span>
                                      )}
                                    </div>
                                    <div className={`font-bold text-xs ${isRetro ? 'text-purple-900 dark:text-purple-100' : 'text-amber-800 dark:text-amber-300'}`}>
                                      {ev.transit_rashi_name}
                                      <span className={`text-[10px] font-normal ml-1 ${isRetro ? 'text-purple-700 dark:text-purple-200/80' : 'text-slate-600 dark:text-slate-400'}`}>
                                        ({ev.transit_rashi_tamil})
                                      </span>
                                    </div>
                                    <div className={`text-[11px] font-mono tabular-nums mt-0.5 ${isRetro ? 'text-purple-900 dark:text-purple-100 font-semibold' : 'text-slate-700 dark:text-slate-300'}`}>
                                      {ev.start_date} → {ev.end_date}
                                    </div>
                                    <div className={`text-[10px] font-semibold mt-0.5 ${isRetro ? 'text-purple-800 dark:text-purple-200' : 'text-cyan-700 dark:text-cyan-400'}`}>
                                      House {ev.house_from_natal_lagna} (Lagna) &bull; House {ev.house_from_natal_rashi} (Moon)
                                    </div>
                                    <div className={`text-[9px] mt-0.5 font-mono flex items-center justify-center gap-1 flex-wrap ${isRetro ? 'text-purple-700 dark:text-purple-200/80' : 'text-slate-600 dark:text-slate-400'}`}>
                                      <span>{ev.nakshatra_name}</span>
                                      {getStarLordShort(ev.nakshatra_name) && (
                                        <span className={`font-bold ${isRetro ? 'text-purple-800 dark:text-purple-200' : 'text-amber-700 dark:text-amber-400'}`}>({getStarLordShort(ev.nakshatra_name)})</span>
                                      )}
                                      <span className={isRetro ? 'text-purple-600 dark:text-purple-300/80' : 'text-slate-500'}>P{ev.pada}</span>
                                    </div>
                                  </div>
                                  {i < arr.length - 1 && (
                                    <ArrowRight className={`w-3.5 h-3.5 flex-shrink-0 ${isRetro || nextIsRetro ? 'text-purple-600 dark:text-purple-400' : 'text-amber-600 dark:text-amber-500'}`} />
                                  )}
                                </React.Fragment>
                              );
                            })}
                          </div>

                          {/* Sign Ingress & Retrograde Station Notifications */}
                          {transitions.length > 0 && (
                            <div className="space-y-1">
                              {transitions.map((tr, tIdx) =>
                                tr.isSameSignMotionChange ? (
                                  <div
                                    key={tIdx}
                                    className="bg-purple-500/15 border border-purple-500/40 px-3 py-1.5 rounded-lg text-[11px] text-purple-900 dark:text-purple-100 flex items-center gap-2"
                                  >
                                    <Sparkles className="w-3.5 h-3.5 text-purple-700 dark:text-purple-300 flex-shrink-0" />
                                    <span>
                                      <strong>{tr.next.is_retrograde ? 'Retrograde (வக்ரம்) Station:' : 'Direct Motion Resumed:'}</strong>{' '}
                                      {g.name} stayed in <strong className="text-slate-900 dark:text-white">{tr.next.transit_rashi_name}</strong> ({tr.prev.start_date} → {tr.prev.end_date} {tr.prev.is_retrograde ? 'Retrograde' : 'Direct'}) and{' '}
                                      {tr.next.is_retrograde ? 'turned Retrograde (shaded purple)' : 'resumed Direct motion'} on{' '}
                                      <strong className="text-purple-800 dark:text-purple-200 font-mono">{tr.next.start_date}</strong>!
                                    </span>
                                  </div>
                                ) : (
                                  <div
                                    key={tIdx}
                                    className="bg-emerald-500/15 border border-emerald-600/30 dark:border-emerald-500/25 px-3 py-1.5 rounded-lg text-[11px] text-emerald-900 dark:text-emerald-200 flex items-center gap-2"
                                  >
                                    <Sparkles className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 flex-shrink-0" />
                                    <span>
                                      <strong>Sign Ingress Detected:</strong> {g.name} moved from{' '}
                                      <strong className="text-slate-900 dark:text-white">{tr.prev.transit_rashi_name}</strong> to{' '}
                                      <strong className="text-emerald-800 dark:text-emerald-300">{tr.next.transit_rashi_name}</strong>
                                      {tr.next.is_retrograde ? ' (Retrograde / வக்ரம்)' : ''} on{' '}
                                      <strong className="text-slate-900 dark:text-white font-mono">{tr.next.start_date}</strong>!
                                    </span>
                                  </div>
                                )
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })()}

              {/* 9 Graha Snapshot Table */}
              {(transitViewMode === 'snapshot_start' || transitViewMode === 'snapshot_end') && (
                <div className="space-y-3">
                  <div className="bg-amber-500/15 border border-amber-600/35 dark:border-amber-500/35 p-3 rounded-xl text-[11px] text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 text-amber-700 dark:text-amber-400 flex-shrink-0 mt-0.5" />
                    <div>
                      <strong className="text-slate-900 dark:text-white block mb-0.5">
                        Single-Day Snapshot ({transitViewMode === 'snapshot_start' ? apiResponse.requested_timeline.start_date : apiResponse.requested_timeline.end_date})
                      </strong>
                      <span>
                        This table shows where the 9 Grahas were on <em>this exact single day</em>. On this start date, Saturn happened to be in{' '}
                        <strong className="text-amber-800 dark:text-amber-300">
                          {transitViewMode === 'snapshot_start'
                            ? activeTransitTimeline.transit_snapshot_start.find(g => g.graha_key === 'Saturn')?.transit_rashi_name
                            : activeTransitTimeline.transit_snapshot_end.find(g => g.graha_key === 'Saturn')?.transit_rashi_name}
                        </strong>
                        . It did <strong>NOT</strong> stay there for years! To see all dates when Saturn changed signs, switch to{' '}
                        <button
                          type="button"
                          onClick={() => setTransitViewMode('saturn_tracker')}
                          className="underline text-cyan-700 dark:text-cyan-300 font-bold hover:text-slate-950 dark:hover:text-white cursor-pointer"
                        >
                          Saturn Tracker
                        </button>{' '}
                        or{' '}
                        <button
                          type="button"
                          onClick={() => setTransitViewMode('timeline_events')}
                          className="underline text-emerald-700 dark:text-emerald-300 font-bold hover:text-slate-950 dark:hover:text-white cursor-pointer"
                        >
                          Sign Ingress Events
                        </button>
                        .
                      </span>
                    </div>
                  </div>

                  <div className="glass-table-wrap rounded-xl overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="glass-thead text-slate-700 dark:text-slate-300 font-mono text-[11px] uppercase">
                      <tr>
                        <th className="py-2.5 px-3">Graha (Planet)</th>
                        <th className="py-2.5 px-3">Transit Rashi (Sign)</th>
                        <th className="py-2.5 px-3">Degree (Sputa)</th>
                        <th className="py-2.5 px-3">Nakshatra &amp; Pada</th>
                        <th className="py-2.5 px-3 text-center bg-cyan-500/10 text-cyan-800 dark:text-cyan-300">
                          Relative to Lagna ({activeTransitTimeline.natal_reference.natal_lagna_sign.split(' ')[0]})
                        </th>
                        <th className="py-2.5 px-3 text-center bg-rose-500/10 text-rose-800 dark:text-rose-300">
                          Relative to Moon ({activeTransitTimeline.natal_reference.natal_rashi_sign.split(' ')[0]})
                        </th>
                        <th className="py-2.5 px-3 text-center">Motion</th>
                      </tr>
                    </thead>
                    <tbody className="glass-tbody text-slate-700 dark:text-slate-300">
                      {(transitViewMode === 'snapshot_start'
                        ? activeTransitTimeline.transit_snapshot_start
                        : activeTransitTimeline.transit_snapshot_end
                      ).map(g => (
                        <tr
                          key={g.graha_key}
                          className={g.is_retrograde ? 'bg-purple-500/10' : ''}
                        >
                          <td className="py-2.5 px-3 font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                            <span>{g.graha_name}</span>
                            <span className="text-[10px] text-slate-500 dark:text-slate-400 font-normal">({g.graha_tamil})</span>
                          </td>
                          <td className={`py-2.5 px-3 font-semibold ${g.is_retrograde ? 'text-purple-800 dark:text-purple-200' : 'text-amber-800 dark:text-amber-300'}`}>
                            {g.transit_rashi_name}{' '}
                            <span className="text-[10px] text-slate-500 dark:text-slate-400">({g.transit_rashi_tamil})</span>
                          </td>
                          <td className="py-2.5 px-3 font-mono tabular-nums text-cyan-700 dark:text-cyan-400">
                            {g.degree_sputa}
                          </td>
                          <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-semibold text-slate-900 dark:text-slate-200">{g.graha_pada_chara.nakshatra_name}</span>
                              {getStarLordShort(g.graha_pada_chara.nakshatra_name) && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-600/25 dark:border-amber-500/20">
                                  ({getStarLordShort(g.graha_pada_chara.nakshatra_name)})
                                </span>
                              )}
                              <span className="text-amber-700 dark:text-amber-400 text-[11px] font-mono">Pada {g.graha_pada_chara.pada}</span>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-center bg-cyan-500/5">
                            <span className="font-bold text-cyan-800 dark:text-cyan-300 bg-cyan-500/15 px-2 py-0.5 rounded border border-cyan-600/25 dark:border-cyan-500/25">
                              House {g.relative_to_natal_lagna.house_number}
                            </span>
                            <span className="block text-[10px] text-slate-600 dark:text-slate-400 mt-0.5">
                              {g.relative_to_natal_lagna.house_title}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-center bg-rose-500/5">
                            <span className="font-bold text-rose-800 dark:text-rose-300 bg-rose-500/15 px-2 py-0.5 rounded border border-rose-600/25 dark:border-rose-500/25">
                              House {g.relative_to_natal_rashi.house_number}
                            </span>
                            <span className="block text-[10px] text-slate-600 dark:text-slate-400 mt-0.5">
                              {g.relative_to_natal_rashi.house_title}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            {g.is_retrograde ? (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-purple-500/20 text-purple-900 dark:text-purple-200 border border-purple-500/45">
                                ℞ RETROGRADE
                              </span>
                            ) : (
                              <span className="text-slate-500 dark:text-slate-400 text-[10px]">DIRECT</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Major Sign Ingress Events Timeline */}
              {transitViewMode === 'timeline_events' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-600 dark:text-slate-400">
                        Chronological list of planetary sign entries throughout the requested timeline:
                      </span>
                      {selectedGrahaFilter !== 'all' && (
                        <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-600/30 dark:border-amber-500/25">
                          Filtering: {selectedGrahaFilter}
                        </span>
                      )}
                    </div>
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-500 dark:text-slate-400" />
                      <input
                        type="text"
                        placeholder="Filter planet or sign..."
                        value={transitSearch}
                        onChange={e => setTransitSearch(e.target.value)}
                        className="glass-control pl-8 pr-3 py-1 rounded-lg text-xs text-slate-900 dark:text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-400"
                      />
                    </div>
                  </div>

                  <div className="glass-table-wrap rounded-xl overflow-x-auto max-h-[500px] overflow-y-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="glass-thead text-slate-700 dark:text-slate-300 font-mono text-[11px] uppercase sticky top-0 z-10">
                        <tr>
                          <th className="py-2.5 px-3">Graha</th>
                          <th className="py-2.5 px-3">Transit Rashi</th>
                          <th className="py-2.5 px-3 text-center">Motion</th>
                          <th className="py-2.5 px-3">Start Date</th>
                          <th className="py-2.5 px-3">End Date</th>
                          <th className="py-2.5 px-3 text-center">From Lagna</th>
                          <th className="py-2.5 px-3 text-center">From Rashi</th>
                          <th className="py-2.5 px-3">Star Occupied</th>
                          <th className="py-2.5 px-3">Summary</th>
                        </tr>
                      </thead>
                      <tbody className="glass-tbody text-slate-700 dark:text-slate-300">
                        {activeTransitTimeline.major_transits_timeline
                          .filter(ev => {
                            const matchesGraha = selectedGrahaFilter === 'all' || ev.graha_name.toLowerCase().includes(selectedGrahaFilter.toLowerCase());
                            const matchesSearch = !transitSearch.trim() ||
                              ev.graha_name.toLowerCase().includes(transitSearch.toLowerCase()) ||
                              ev.transit_rashi_name.toLowerCase().includes(transitSearch.toLowerCase()) ||
                              ev.start_date.includes(transitSearch) ||
                              ev.end_date.includes(transitSearch);
                            return matchesGraha && matchesSearch;
                          })
                          .map((ev, idx) => (
                            <tr
                              key={idx}
                              className={ev.is_retrograde ? 'bg-purple-500/10' : ''}
                            >
                              <td className="py-2 px-3 font-bold text-slate-900 dark:text-white">{ev.graha_name}</td>
                              <td className={`py-2 px-3 font-semibold ${ev.is_retrograde ? 'text-purple-800 dark:text-purple-200' : 'text-amber-800 dark:text-amber-300'}`}>
                                {ev.transit_rashi_name}
                              </td>
                              <td className="py-2 px-3 text-center">
                                {ev.is_retrograde ? (
                                  <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-purple-500/20 text-purple-900 dark:text-purple-200 border border-purple-500/45">
                                    ℞ RETROGRADE
                                  </span>
                                ) : (
                                  <span className="text-slate-600 dark:text-slate-400 text-[10px] font-semibold">DIRECT</span>
                                )}
                              </td>
                              <td className="py-2 px-3 font-mono tabular-nums text-cyan-700 dark:text-cyan-400">{ev.start_date}</td>
                              <td className="py-2 px-3 font-mono tabular-nums text-rose-700 dark:text-rose-400">{ev.end_date}</td>
                              <td className="py-2 px-3 text-center">
                                <span className="font-bold text-cyan-800 dark:text-cyan-300 bg-cyan-500/15 px-2 py-0.5 rounded text-[11px]">
                                  House {ev.house_from_natal_lagna}
                                </span>
                              </td>
                              <td className="py-2 px-3 text-center">
                                <span className="font-bold text-rose-800 dark:text-rose-300 bg-rose-500/15 px-2 py-0.5 rounded text-[11px]">
                                  House {ev.house_from_natal_rashi}
                                </span>
                              </td>
                              <td className="py-2 px-3 text-slate-700 dark:text-slate-300">
                                <div className="font-semibold text-slate-900 dark:text-slate-200 flex items-center gap-1.5 flex-wrap">
                                  <span>{ev.nakshatra_name}</span>
                                  {getStarLordShort(ev.nakshatra_name) && (
                                    <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-600/25 dark:border-amber-500/20">
                                      ({getStarLordShort(ev.nakshatra_name)})
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10px] text-slate-600 dark:text-slate-400 font-mono mt-0.5">
                                  Pada {ev.pada}
                                </div>
                              </td>
                              <td className={`py-2 px-3 text-[11px] font-mono ${ev.is_retrograde ? 'text-purple-800 dark:text-purple-200/90' : 'text-slate-600 dark:text-slate-400'}`}>
                                {ev.summary_text}
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Saturn Dedicated Sani Peyarchi Tracker */}
              {transitViewMode === 'saturn_tracker' && (
                <div className="space-y-4">
                  <div className="glass-subpanel border-amber-600/35 dark:border-amber-500/35 rounded-xl p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h5 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                          <span>🪐</span>
                          Saturn (Sani Bhagavan) Orbit &amp; Transit Engine Verification
                        </h5>
                        <p className="text-xs text-slate-700 dark:text-slate-300 mt-1 max-w-3xl leading-relaxed">
                          Astronomical Orbital Period: <strong>29.457 Julian Years</strong> for 360° zodiac = <strong>~2.46 years (around 30 months)</strong> per sign.
                          Below is the exact chronological sequence of every Saturn sign ingress across your selected timeline ({apiResponse.requested_timeline.start_date} to {apiResponse.requested_timeline.end_date}). Notice that Saturn systematically advances to the next sign every 2 to 2.8 years!
                        </p>
                      </div>
                      <div className="glass-control px-3 py-1.5 rounded-lg text-xs font-mono text-amber-800 dark:text-amber-300 font-bold">
                        Rate: ~12.2° per year (~2.5 yrs / 30°)
                      </div>
                    </div>
                  </div>

                  <div className="glass-table-wrap rounded-xl overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="glass-thead text-slate-700 dark:text-slate-300 font-mono text-[11px] uppercase">
                        <tr>
                          <th className="py-2.5 px-3">#</th>
                          <th className="py-2.5 px-3">Transit Sign</th>
                          <th className="py-2.5 px-3 text-center">Motion</th>
                          <th className="py-2.5 px-3">Start Date</th>
                          <th className="py-2.5 px-3">End Date</th>
                          <th className="py-2.5 px-3 text-center">Duration</th>
                          <th className="py-2.5 px-3 text-center bg-cyan-500/10 text-cyan-800 dark:text-cyan-300">House from Lagna</th>
                          <th className="py-2.5 px-3 text-center bg-rose-500/10 text-rose-800 dark:text-rose-300">House from Moon</th>
                          <th className="py-2.5 px-3">Star &amp; Pada</th>
                          <th className="py-2.5 px-3 text-center">Stay Length</th>
                        </tr>
                      </thead>
                      <tbody className="glass-tbody text-slate-700 dark:text-slate-300">
                        {activeTransitTimeline.major_transits_timeline
                          .filter(ev => ev.graha_name.includes('Saturn') || ev.graha_name.includes('சனி'))
                          .map((ev, idx) => {
                            let durStr = '-';
                            try {
                              const d1 = new Date(ev.start_date);
                              const d2 = new Date(ev.end_date);
                              const days = Math.round((d2.getTime() - d1.getTime()) / (1000 * 60 * 60 * 24));
                              const yrs = (days / 365.25).toFixed(1);
                              durStr = `${days} days (~${yrs} yrs)`;
                            } catch {}

                            return (
                              <tr
                                key={idx}
                                className={ev.is_retrograde ? 'bg-purple-500/10' : ''}
                              >
                                <td className="py-2.5 px-3 font-mono tabular-nums text-slate-500 dark:text-slate-400">{idx + 1}</td>
                                <td className={`py-2.5 px-3 font-bold ${ev.is_retrograde ? 'text-purple-800 dark:text-purple-200' : 'text-amber-800 dark:text-amber-300'}`}>
                                  {ev.transit_rashi_name} <span className="text-[10px] text-slate-500 dark:text-slate-400 font-normal">({ev.transit_rashi_tamil})</span>
                                </td>
                                <td className="py-2.5 px-3 text-center">
                                  {ev.is_retrograde ? (
                                    <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-purple-500/20 text-purple-900 dark:text-purple-200 border border-purple-500/45">
                                      ℞ RETROGRADE
                                    </span>
                                  ) : (
                                    <span className="text-slate-600 dark:text-slate-400 text-[10px] font-semibold">DIRECT</span>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 font-mono tabular-nums text-cyan-700 dark:text-cyan-400">{ev.start_date}</td>
                                <td className="py-2.5 px-3 font-mono tabular-nums text-rose-700 dark:text-rose-400">{ev.end_date}</td>
                                <td className="py-2.5 px-3 text-center font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-500/5">
                                  {durStr}
                                </td>
                                <td className="py-2.5 px-3 text-center bg-cyan-500/5">
                                  <span className="font-bold text-cyan-800 dark:text-cyan-300 bg-cyan-500/15 px-2 py-0.5 rounded text-[11px]">
                                    House {ev.house_from_natal_lagna}
                                  </span>
                                  <span className="block text-[10px] text-slate-600 dark:text-slate-400 mt-0.5">{ev.house_from_natal_lagna_title}</span>
                                </td>
                                <td className="py-2.5 px-3 text-center bg-rose-500/5">
                                  <span className="font-bold text-rose-800 dark:text-rose-300 bg-rose-500/15 px-2 py-0.5 rounded text-[11px]">
                                    House {ev.house_from_natal_rashi}
                                  </span>
                                  <span className="block text-[10px] text-slate-600 dark:text-slate-400 mt-0.5">{ev.house_from_natal_rashi_title}</span>
                                </td>
                                <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-semibold text-slate-900 dark:text-slate-200">{ev.nakshatra_name}</span>
                                    {getStarLordShort(ev.nakshatra_name) && (
                                      <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-600/25 dark:border-amber-500/20">
                                        ({getStarLordShort(ev.nakshatra_name)})
                                      </span>
                                    )}
                                    <span className="text-slate-600 dark:text-slate-400 text-[11px] font-mono">(P{ev.pada})</span>
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 text-center">
                                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-600/25 dark:border-amber-500/20">
                                    ~2.5 YRS / SIGN
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* SUB-TAB: OPTION B HIGH-DENSITY LLM MARKDOWN (ZERO PII) */}
          {activeSubTab === 'markdown' && (
            <div className="glass-subpanel rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between pb-3 border-b border-slate-300/60 dark:border-white/10 gap-4">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-amber-700 dark:text-amber-400" />
                    Option B: High-Density LLM Markdown Prompt (Strict Zero-PII)
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                    Anonymized astrological context matrix engineered specifically for Gemini Pro, Claude 3.5, and GPT-4o reasoning.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="glass-segmented flex items-center p-1 rounded-xl text-xs">
                    <button
                      onClick={() => setMarkdownView('preview')}
                      className={`px-3 py-1 rounded-lg font-semibold transition cursor-pointer ${
                        markdownView === 'preview' ? 'glass-btn-primary text-slate-950 font-bold shadow-sm' : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                      }`}
                    >
                      Formatted View
                    </button>
                    <button
                      onClick={() => setMarkdownView('raw')}
                      className={`px-3 py-1 rounded-lg font-semibold transition cursor-pointer ${
                        markdownView === 'raw' ? 'glass-btn-primary text-slate-950 font-bold shadow-sm' : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                      }`}
                    >
                      Raw Prompt Code
                    </button>
                  </div>

                  <button
                    onClick={() => copyToClipboard(llmMarkdownString, 'llm_md')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition shadow-sm cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    {copied === 'llm_md' ? 'Copied LLM Prompt!' : 'Copy Clean LLM Prompt'}
                  </button>

                  <button
                    onClick={() =>
                      downloadFile(
                        `${apiResponse.person_id}_llm_prompt.md`,
                        llmMarkdownString,
                        'text/markdown'
                      )
                    }
                    className="glass-control inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white transition cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-cyan-700 dark:text-cyan-400" />
                    Download .md
                  </button>
                </div>
              </div>

              {/* Badges / Metrics Bar */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="glass-subpanel p-3 rounded-xl flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-emerald-500/15 border border-emerald-600/25 dark:border-emerald-500/25 text-emerald-700 dark:text-emerald-400">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-400">PII Sanitization</div>
                    <div className="text-xs font-bold text-emerald-700 dark:text-emerald-400">100% Stripped &amp; Anonymous</div>
                  </div>
                </div>

                <div className="glass-subpanel p-3 rounded-xl flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-amber-500/15 border border-amber-600/25 dark:border-amber-500/25 text-amber-700 dark:text-amber-400">
                    <Sparkles className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-400">Prompt Footprint</div>
                    <div className="text-xs font-bold text-amber-800 dark:text-amber-300">~{llmTokenEst.toLocaleString()} tokens</div>
                  </div>
                </div>

                <div className="glass-subpanel p-3 rounded-xl flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-cyan-500/15 border border-cyan-600/25 dark:border-cyan-500/25 text-cyan-700 dark:text-cyan-400">
                    <Clock className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-400">Prompt Space Saved</div>
                    <div className="text-xs font-bold text-cyan-800 dark:text-cyan-300">
                      {Math.max(0, Math.round((1 - llmTokenEst / (jsonTokenEst || 1)) * 100))}% reduction vs JSON
                    </div>
                  </div>
                </div>

                <div className="glass-subpanel p-3 rounded-xl flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-purple-500/15 border border-purple-600/25 dark:border-purple-500/25 text-purple-700 dark:text-purple-400">
                    <Globe className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-400">Gochara (Transit)</div>
                    <div className="text-xs font-bold text-purple-800 dark:text-purple-300">Dual Houses (H_L &amp; H_M)</div>
                  </div>
                </div>
              </div>

              {/* Zero-PII Guarantee Notice */}
              <div className="glass-subpanel text-xs text-slate-600 dark:text-slate-400 p-3 rounded-xl flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400 flex-shrink-0 mt-0.5" />
                <div className="leading-relaxed">
                  <strong className="text-slate-900 dark:text-slate-200">Zero-PII Sanitization Guarantee:</strong> Human personal names, age, birth date, birth place, and Tamil prose are permanently excluded from this payload. The LLM only receives astrological coordinates (Lagna, Moon, planetary degrees, D1/D9 matrices, sequential PD sub-periods, and transit house activations).
                </div>
              </div>

              {/* Content Body */}
              {markdownView === 'raw' ? (
                <pre className="glass-control text-cyan-900 dark:text-cyan-300 p-4 rounded-xl text-xs font-mono overflow-x-auto max-h-[550px] leading-relaxed select-all">
                  <code>{llmMarkdownString}</code>
                </pre>
              ) : (
                <div className="glass-control p-5 rounded-xl text-xs text-slate-800 dark:text-slate-200 max-h-[550px] overflow-y-auto space-y-4 font-mono leading-relaxed select-all">
                  <pre className="whitespace-pre-wrap font-mono text-slate-800 dark:text-slate-300 text-xs leading-relaxed">
                    {llmMarkdownString}
                  </pre>
                </div>
              )}
            </div>
          )}

          {activeSubTab === 'json' && (
            <div className="glass-subpanel rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-300/60 dark:border-white/10">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Code2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                    Standardized REST API JSON Response Structure
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                    Includes unique response tag, 1..100 sequence, person profile, D1/D9 placements, and all PD intervals.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => copyToClipboard(jsonString, 'raw_json')}
                    className="glass-control inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white transition cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                    {copied === 'raw_json' ? 'Copied!' : 'Copy JSON'}
                  </button>
                  <button
                    onClick={() =>
                      downloadFile(
                        `${apiResponse.unique_response_id}.json`,
                        jsonString,
                        'application/json'
                      )
                    }
                    className="glass-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-950 transition cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download JSON
                  </button>
                </div>
              </div>

              <pre className="glass-control text-cyan-900 dark:text-cyan-300 p-4 rounded-xl text-xs font-mono overflow-x-auto max-h-[550px] leading-relaxed">
                <code>{jsonString}</code>
              </pre>
            </div>
          )}

          {/* SUB-TAB 4: CLIENT CALL SNIPPETS */}
          {activeSubTab === 'clients' && (
            <div className="space-y-4">
              {/* How to run API server & All-In-One Launcher */}
              <div className="glass-subpanel rounded-xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                    <Terminal className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                    Unified Single-Port Server Startup (UI + ALL REST APIs on Port 3000)
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => copyToClipboard(START_CMD_TEXT, 'copy_start_cmd')}
                      className="glass-control inline-flex items-center gap-1 text-xs text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white px-2.5 py-1 rounded-lg transition cursor-pointer"
                    >
                      <Copy className="w-3 h-3 text-amber-700 dark:text-amber-400" />
                      {copied === 'copy_start_cmd' ? 'Copied start.cmd!' : 'Copy start.cmd'}
                    </button>
                    <button
                      onClick={() => downloadFile('start.cmd', START_CMD_TEXT, 'text/plain')}
                      className="glass-btn-primary inline-flex items-center gap-1 text-xs text-slate-950 font-bold px-2.5 py-1 rounded-lg transition cursor-pointer"
                    >
                      <Download className="w-3 h-3" />
                      Download start.cmd
                    </button>
                  </div>
                </div>

                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  Both the React UI and every REST API endpoint run natively inside a single Express + Vite server on <strong>port 3000</strong> (<code className="text-emerald-700 dark:text-emerald-300 font-semibold">server.ts</code> + <code className="text-emerald-700 dark:text-emerald-300 font-semibold">serverApi.ts</code>). No second port is required in dev or production:
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs font-mono">
                  <div className="glass-control p-3.5 rounded-xl border-amber-600/35 dark:border-amber-500/35 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-amber-800 dark:text-amber-400 font-bold text-[11px]">Option A: Windows Batch (start.cmd)</span>
                      <button
                        onClick={() => copyToClipboard('start.cmd', 'cmd_bat')}
                        className="text-slate-500 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white cursor-pointer"
                      >
                        {copied === 'cmd_bat' ? 'Copied' : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                    <code className="text-emerald-800 dark:text-emerald-300 block">start.cmd</code>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 font-sans">
                      Double-click in Windows Explorer or execute in cmd to launch the unified Port 3000 UI + REST server.
                    </p>
                  </div>

                  <div className="glass-control p-3.5 rounded-xl border-cyan-600/35 dark:border-cyan-500/35 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-cyan-800 dark:text-cyan-400 font-bold text-[11px]">Option B: Cross-Platform Dev / Prod</span>
                      <button
                        onClick={() => copyToClipboard('npm run dev', 'cmd_npm_all')}
                        className="text-slate-500 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white cursor-pointer"
                      >
                        {copied === 'cmd_npm_all' ? 'Copied' : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                    <code className="text-cyan-800 dark:text-cyan-300 block">npm run dev</code>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 font-sans">
                      Serves React UI + all REST APIs natively on port 3000. For built production bundles use <code className="text-cyan-800 dark:text-cyan-300 font-semibold">npm run build &amp;&amp; npm start</code>.
                    </p>
                  </div>
                </div>

                <div className="glass-control text-[11px] text-slate-600 dark:text-slate-400 p-2.5 rounded-lg space-y-1">
                  <div className="font-semibold text-slate-800 dark:text-slate-200">Native Single-Port Endpoints (:3000):</div>
                  <div className="flex flex-wrap items-center gap-3 font-mono">
                    <span className="text-emerald-700 dark:text-emerald-400"><code>UI + API</code>: http://localhost:3000</span>
                    <span className="text-slate-400 dark:text-slate-600">|</span>
                    <span className="text-cyan-700 dark:text-cyan-400"><code>POST /api/horoscope/query</code></span>
                    <span className="text-slate-400 dark:text-slate-600">|</span>
                    <span className="text-amber-700 dark:text-amber-400"><code>GET /api/content</code></span>
                    <span className="text-slate-400 dark:text-slate-600">|</span>
                    <span className="text-violet-700 dark:text-violet-400"><code>GET /api/natal/dump</code></span>
                    <span className="text-slate-400 dark:text-slate-600">|</span>
                    <span className="text-rose-700 dark:text-rose-400"><code>GET /api/transit/dump</code></span>
                  </div>
                </div>
              </div>

              {/* Option B: LLM Markdown Request (Zero PII) */}
              <div className="glass-subpanel border-indigo-500/35 rounded-xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-amber-700 dark:text-amber-400" />
                    <span className="text-sm font-bold text-slate-900 dark:text-white">
                      Option B: Direct LLM Prompt Call (format=llm_markdown, Zero PII)
                    </span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-600/30 dark:border-emerald-500/30">
                      PII Stripped
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => copyToClipboard(curlMarkdownCommand, 'curl_md')}
                      className="glass-control inline-flex items-center gap-1 text-xs text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white px-2.5 py-1 rounded-lg cursor-pointer"
                    >
                      <Copy className="w-3 h-3 text-cyan-700 dark:text-cyan-400" />
                      {copied === 'curl_md' ? 'Copied cURL!' : 'Copy cURL'}
                    </button>
                    <button
                      onClick={() => copyToClipboard(pythonMarkdownClientCode, 'py_md')}
                      className="glass-control inline-flex items-center gap-1 text-xs text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white px-2.5 py-1 rounded-lg cursor-pointer"
                    >
                      <Copy className="w-3 h-3 text-emerald-700 dark:text-emerald-400" />
                      {copied === 'py_md' ? 'Copied Python!' : 'Copy Python'}
                    </button>
                  </div>
                </div>

                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  Call the API with <code className="text-amber-800 dark:text-amber-300 font-mono font-semibold">format=llm_markdown</code>. The server automatically excludes all personal identifiers (name, age, DOB, POB, Tamil text) and returns a concise, token-compressed Markdown document with 100% of astrological coordinates ready for Gemini or Claude.
                </p>

                <pre className="glass-control text-cyan-900 dark:text-cyan-300 p-4 rounded-xl text-xs font-mono overflow-x-auto leading-relaxed">
                  <code>{curlMarkdownCommand}</code>
                </pre>
              </div>

              {/* cURL Example (Default Full JSON) */}
              <div className="glass-subpanel rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                    <Code2 className="w-4 h-4 text-cyan-700 dark:text-cyan-400" />
                    Default Full JSON Response (cURL Command)
                  </div>
                  <button
                    onClick={() => copyToClipboard(curlCommand, 'curl')}
                    className="glass-control inline-flex items-center gap-1 text-xs text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white px-2.5 py-1 rounded-lg cursor-pointer"
                  >
                    <Copy className="w-3 h-3 text-amber-700 dark:text-amber-400" />
                    {copied === 'curl' ? 'Copied!' : 'Copy cURL'}
                  </button>
                </div>
                <pre className="glass-control text-slate-800 dark:text-slate-200 p-4 rounded-xl text-xs font-mono overflow-x-auto leading-relaxed">
                  <code>{curlCommand}</code>
                </pre>
              </div>

              {/* Python requests Example (Option B vs Full) */}
              <div className="glass-subpanel rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                    <Code2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                    Python Client Example (Option B: LLM Markdown Prompt Injection)
                  </div>
                  <button
                    onClick={() => copyToClipboard(pythonMarkdownClientCode, 'py_client')}
                    className="glass-control inline-flex items-center gap-1 text-xs text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white px-2.5 py-1 rounded-lg cursor-pointer"
                  >
                    <Copy className="w-3 h-3 text-amber-700 dark:text-amber-400" />
                    {copied === 'py_client' ? 'Copied!' : 'Copy Python'}
                  </button>
                </div>
                <pre className="glass-control text-emerald-900 dark:text-emerald-300 p-4 rounded-xl text-xs font-mono overflow-x-auto leading-relaxed">
                  <code>{pythonMarkdownClientCode}</code>
                </pre>
              </div>
            </div>
          )}

            </div>
          )}
        </div>
      )}

      {/* SECTION 3: COMPLETE DASHA REFERENCE */}
      <section className="glass-panel rounded-2xl overflow-hidden">
        <button
          type="button"
          onClick={() => setExpandDashaReference(!expandDashaReference)}
          className="glass-header-slab w-full p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3 text-left cursor-pointer"
          aria-expanded={expandDashaReference}
        >
          <span className="flex items-center gap-2.5">
            <span className="glass-control w-8 h-8 rounded-lg flex items-center justify-center text-emerald-700 dark:text-emerald-400">
              <Calendar className="w-4 h-4" />
            </span>
            <span>
              <span className="block text-sm font-bold text-slate-900 dark:text-white">3. Complete Vimshottari Dasha Reference</span>
              <span className="block text-xs text-slate-600 dark:text-slate-400">
                {apiResponse?.person_profile.date_of_birth ?? 'DOB unavailable'} to {dashaTree[dashaTree.length - 1]?.endDate ?? 'latest stored date'}
                {' '}· {dashaReferenceIntervals.length} PD periods
              </span>
            </span>
          </span>
          {expandDashaReference ? <ChevronUp className="w-4 h-4 text-slate-700 dark:text-slate-300" /> : <ChevronDown className="w-4 h-4 text-slate-700 dark:text-slate-300" />}
        </button>

        {expandDashaReference && (
          <div className="p-4 sm:p-5 space-y-2">
            {(dashaLoadState === 'loading' || dashaLoadState === 'error') && (
              <div className="border-b border-slate-300/60 dark:border-white/10 pb-2 text-xs">
                {dashaLoadState === 'loading' && <span className="text-slate-500 dark:text-slate-400">Loading saved PD notes...</span>}
                {dashaLoadState === 'error' && <span className="text-rose-700 dark:text-rose-300">Saved notes unavailable: {dashaLoadError}</span>}
              </div>
            )}
            {dashaTree.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-600 dark:text-slate-400">No dasha periods are available for this native.</p>
            ) : dashaTree.map((mahadasha) => (
              <details key={`${mahadasha.lord}-${mahadasha.startDate}`} className="glass-subpanel rounded-xl">
                <summary className="cursor-pointer list-none px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="flex items-center gap-2 font-bold text-amber-800 dark:text-amber-300">
                    {mahadasha.lord} MD
                  </span>
                  <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">{mahadasha.startDate} to {mahadasha.endDate}</span>
                </summary>
                <div className="px-3 pb-3 space-y-2">
                  {mahadasha.antardashas.map((antardasha) => {
                    const adPdFeeds: PdFeedItem[] = antardasha.intervals.map(interval => {
                      const periodKey = getDashaEvaluationKey(apiResponse?.person_id ?? apiPersonId, interval);
                      const evaluation = dashaEvaluations[periodKey] ?? interval;
                      return {
                        mahadasha_lord: interval.mahadasha_lord_md,
                        antardasha_lord: interval.antardasha_lord_ad,
                        pratyantardasha_lord: interval.pratyantardasha_lord_pd,
                        start_date: interval.start_date,
                        end_date: interval.end_date,
                        notes: evaluation.notes ?? null,
                        evaluation_rating: evaluation.evaluation_rating ?? null,
                        duration_days: interval.duration_days ?? undefined
                      };
                    });
                    const adIdentity: AntardashaNarrativeIdentity = {
                      mahadasha_lord_md: mahadasha.lord,
                      antardasha_lord_ad: antardasha.lord,
                      start_date: antardasha.startDate,
                      end_date: antardasha.endDate
                    };
                    const adKey = getAntardashaNarrativeKey(dashaPersonId, adIdentity);
                    const adNarrative = adNarratives[adKey];
                    const adCustomPrompt = adPromptOverrides[adKey];

                    return (
                      <details
                        key={`${antardasha.lord}-${antardasha.startDate}`}
                        className="border border-slate-300/70 dark:border-white/10 rounded-lg bg-white/40 dark:bg-slate-950/35"
                        onToggle={(e) => {
                          if ((e.currentTarget as HTMLDetailsElement).open) {
                            handleAntardashaToggle(mahadasha.lord, antardasha.lord);
                          }
                        }}
                      >
                        <summary className="cursor-pointer list-none px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-cyan-800 dark:text-cyan-300">
                            {antardasha.lord} AD
                            {adNarrative && <span className="ml-2 rounded border border-cyan-600/30 dark:border-cyan-500/30 px-1.5 py-0.5 text-[10px] font-medium text-cyan-800 dark:text-cyan-300">Summary Ready</span>}
                          </span>
                          <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">{antardasha.startDate} to {antardasha.endDate}</span>
                        </summary>
                        <div className="px-3 pb-2 space-y-2">
                          {/* AD Summary Section */}
                          <DashaAdNarrativeCard
                            personId={dashaPersonId}
                            mahadashaLord={mahadasha.lord}
                            antardashaLord={antardasha.lord}
                            startDate={antardasha.startDate}
                            endDate={antardasha.endDate}
                            apiBaseUrl={apiBaseUrl}
                            pdFeeds={adPdFeeds}
                            cachedNarrative={adNarrative}
                            customPromptOverride={adCustomPrompt}
                            onNarrativeGenerated={generated => {
                              setAdNarratives(prev => {
                                const next = { ...prev, [adKey]: generated };
                                storeAntardashaNarrative(adKey, generated);
                                return next;
                              });
                            }}
                          />

                          {antardasha.intervals.map(interval => {
                            const periodKey = getDashaEvaluationKey(apiResponse?.person_id ?? apiPersonId, interval);
                            const evaluation = dashaEvaluations[periodKey] ?? interval;
                            const saveState = dashaSaveStates[periodKey];
                            const hasDbRecord = dashaDatabaseRecords.some(record =>
                              getDashaEvaluationKey(apiResponse?.person_id ?? apiPersonId, record) === periodKey
                            );
                            const ratingOptions: { value: DashaEvaluationRating; label: string; selected: string; idle: string }[] = [
                              { value: 0, label: 'Red 0', selected: 'bg-rose-500/20 text-rose-800 dark:text-rose-200 border-rose-500/60', idle: 'text-rose-700 dark:text-rose-300 border-rose-500/30 hover:bg-rose-500/10' },
                              { value: 5, label: 'Yellow 5', selected: 'bg-amber-500/20 text-amber-900 dark:text-amber-100 border-amber-500/60', idle: 'text-amber-800 dark:text-amber-300 border-amber-500/30 hover:bg-amber-500/10' },
                              { value: 10, label: 'Green 10', selected: 'bg-emerald-500/20 text-emerald-900 dark:text-emerald-100 border-emerald-500/60', idle: 'text-emerald-700 dark:text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/10' }
                            ];
                            const markerColor = evaluation.evaluation_rating === 10
                              ? 'bg-emerald-500 dark:bg-emerald-400'
                              : evaluation.evaluation_rating === 5
                                ? 'bg-amber-500 dark:bg-amber-400'
                                : evaluation.evaluation_rating === 0
                                  ? 'bg-rose-500 dark:bg-rose-400'
                                  : 'bg-slate-400 dark:bg-slate-600';

                            return (
                              <details key={interval.sequence_index} className="border-t border-slate-300/60 dark:border-white/10">
                                <summary className="cursor-pointer list-none py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                                  <span className="flex items-center gap-2 font-medium text-emerald-800 dark:text-emerald-300">
                                    <i className={`w-2 h-2 rounded-full ${markerColor}`} />
                                    <span>{interval.pratyantardasha_lord_pd} PD</span>
                                    {evaluation.evaluation_rating !== null && <span className="text-slate-600 dark:text-slate-400">({evaluation.evaluation_rating})</span>}
                                    {evaluation.notes && <span className="max-w-[35rem] truncate font-normal text-slate-700 dark:text-slate-300" title={evaluation.notes}>· {evaluation.notes}</span>}
                                  </span>
                                  <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">{interval.start_date} to {interval.end_date}</span>
                                </summary>
                                <div className="pb-3 space-y-3">
                                  <div className="text-[11px] text-slate-600 dark:text-slate-400 flex flex-wrap gap-x-4 gap-y-1">
                                    <span>{interval.duration_days ?? '-'} days</span>
                                    <span>{interval.full_lord_hierarchy}</span>
                                  </div>
                                  <label className="block space-y-1.5">
                                    <span className="flex items-center justify-between text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                                      <span>Landmark event</span>
                                      <span className="font-mono text-slate-500 dark:text-slate-400">{(evaluation.notes ?? '').length}/1000</span>
                                    </span>
                                    <textarea
                                      maxLength={1000}
                                      rows={4}
                                      value={evaluation.notes ?? ''}
                                      onChange={event => updateDashaEvaluation(interval, { notes: event.target.value || null })}
                                      placeholder="Record a notable event from this period..."
                                      className="glass-control w-full resize-y rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-500 focus:border-emerald-400 focus:outline-none"
                                    />
                                  </label>
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="mr-1 text-[11px] font-semibold text-slate-700 dark:text-slate-300">Evaluation</span>
                                    {ratingOptions.map(option => (
                                      <button
                                        key={option.value}
                                        type="button"
                                        aria-pressed={evaluation.evaluation_rating === option.value}
                                        onClick={() => updateDashaEvaluation(interval, { evaluation_rating: option.value })}
                                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${evaluation.evaluation_rating === option.value ? option.selected : option.idle}`}
                                      >
                                        {option.label}
                                      </button>
                                    ))}
                                    {evaluation.evaluation_rating !== null && (
                                      <button
                                        type="button"
                                        onClick={() => updateDashaEvaluation(interval, { evaluation_rating: null })}
                                        className="px-2 py-1 text-[11px] text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white cursor-pointer"
                                      >
                                        Clear
                                      </button>
                                    )}
                                  </div>
                                  <div className="flex flex-wrap items-center gap-3">
                                    <button
                                      type="button"
                                      disabled={saveState === 'saving'}
                                      onClick={() => void handleSaveDashaEvaluation(interval)}
                                      className="glass-control inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-slate-800 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                                    >
                                      {saveState === 'saved' ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" /> : <Save className="h-3.5 w-3.5" />}
                                      {saveState === 'saving' ? 'Saving...' : saveState === 'saved' ? 'Saved' : 'Save note'}
                                    </button>
                                    {!hasDbRecord && dashaLoadState === 'ready' && <span className="text-[11px] text-slate-600 dark:text-slate-400">Stored to browser &amp; syncs to DB.</span>}
                                    {saveState === 'error' && <span className="text-[11px] text-rose-700 dark:text-rose-300">{dashaSaveErrors[periodKey]}</span>}
                                    {saveState === 'dirty' && <span className="text-[11px] text-amber-800 dark:text-amber-300">Unsaved changes</span>}
                                  </div>
                                </div>
                              </details>
                            );
                          })}
                        </div>
                      </details>
                    );
                  })}
                </div>
              </details>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
