import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Zap,
  Sparkles,
  Compass,
  Moon,
  Layers,
  Clock,
  Eye,
  Copy,
  Check,
  AlertTriangle,
  ShieldCheck,
  Activity,
  ArrowRight,
  TrendingUp,
  RefreshCw,
  Info,
  ChevronDown,
  ChevronUp,
  Key,
  CheckCircle2,
  XCircle,
  Cpu,
  FileText,
  FileCode,
  Download,
  Trash2,
  Plus,
  X,
  Lock,
  Unlock,
  ShieldAlert
} from 'lucide-react';
import {
  exportEventEnginePdf,
  exportEventEngineHtml,
  EventEngineReportData
} from '../services/eventEngineReportExport';
import {
  testGeminiConnection,
  testClaudeConnection
} from '../services/apiHealthService';
import {
  LLMProviderId,
  LLM_PROVIDERS
} from '../services/llm/types';
import { getPreferredGeminiModel } from '../services/llm/geminiModels';
import {
  RASHI_LIST_META,
  NAKSHATRAS,
  NAKSHATRA_LORDS
} from '../data/transitEphemeris';
import { calculateVimshottariTimelineForProfile } from '../data/dashaCalculator';
import {
  toCleanEnglishPlanet,
  toCleanEnglishSign
} from '../services/llm/adapters';
import { PersonMaster } from '../data/horoscopeData';
import { computeADChamberDynamics, ADChamberDynamics } from '../services/dashaChamberEngine';
import { ADChamberMatrixCard } from './ADChamberMatrixCard';
import { analyzeVedicWindowEvents } from '../services/vedicEventsEngine';
import {
  evaluateNatalDashaPromise,
  NATAL_ASPECT_ORDER,
  NatalDashaPromiseEvaluation,
  NatalPersonProfileInput,
  NatalPlacementRow
} from '../services/natalDashaPromiseEngine';
import {
  EventManufacturingSupersetPayload
} from '../services/llm/types';
import {
  LORD_NAKSHATRA_GATES,
  normalizeLordKey,
  computeNakshatraGateDetails,
  buildEventManufacturingSnapshot,
  GatePerspective,
  ManufacturedEventItem,
  ActiveTransitGrahaDetail,
  NakshatraGateInfo,
  EventClarificationTurn,
  EventThreadProvider
} from '../services/eventManufacturingBuilder';
import {
  EventClarificationContext,
  resolveEventThreadProvider
} from '../services/eventClarificationService';
import { EventClarificationThread } from './EventClarificationThread';
import {
  MonthlyInterpretationRecord,
  MonthlyInterpretationRecordMeta,
  buildMonthlyInterpretationId,
  loadProfileMonthlyInterpretations,
  saveProfileMonthlyInterpretation,
  unlockMonthlyInterpretation,
  lockMonthlyInterpretation,
  protectMonthlyInterpretation,
  deleteMonthlyInterpretation
} from '../services/monthlyInterpretationVaultService';
import { getProfileVaultStatus } from '../services/generalQuestionMeshService';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

export type {
  GatePerspective,
  ManufacturedEventItem,
  ActiveTransitGrahaDetail,
  NakshatraGateInfo
};

export interface DashaPdItem {
  index: number; // 1..9
  pdLord: string; // e.g. "Mercury (Budha)"
  cleanName: string; // e.g. "Mercury"
  startDate: string;
  endDate: string;
  isMonthActive: boolean;
  isSelected: boolean;
}

interface EventManufacturingEngineProps {
  personId: string;
  activeProfile: PersonMaster;
  natalLagnaIdx: number; // 1..12
  natalRashiIdx: number; // 1..12
  selectedMonth: number; // 0..11
  selectedYear: number;
  activeDashaHierarchy: {
    mahadasha: string;
    antardasha: string;
    pratyantardasha: string;
    startDate: string;
    endDate: string;
  };
  flattenedD1: any[];
  flattenedD9?: any[];
  transitPlacements: any[];
  monthlyMoonSpans: any[];
  monthlyGrahaSpans?: any[];
  geminiApiKey?: string;
  anthropicApiKey?: string;
  onSnapshotChange?: (snapshot: EventManufacturingSupersetPayload) => void;
}

function normalizeParsedEventList(rawList: any[], prefix: string): ManufacturedEventItem[] {
  return rawList.map((item: any, idx: number) => {
    const rawProb = item.probabilityScore ?? item.probability ?? item.score ?? 60;
    const probNum = typeof rawProb === 'number' ? rawProb : parseInt(String(rawProb).replace(/\D/g, '') || '60', 10);
    const clampedProb = Math.max(10, Math.min(95, isNaN(probNum) ? 60 : probNum));

    const rawMoonWindow = item.moonWindowDates || item.moonWindow || item.windowDates;
    const rawMoonStr = rawMoonWindow ? String(rawMoonWindow).trim() : '';
    const hasValidMoonStr =
      rawMoonStr.length > 0 &&
      !/^(none|null|n\/a|-)$/i.test(rawMoonStr) &&
      !/^none\b/i.test(rawMoonStr);

    const hasMoonSupport = Boolean(
      item.hasMoonSupport ??
      item.hasMoonTrigger ??
      item.moonSupport ??
      (item.latencyStatus ? item.latencyStatus === 'acute_moon_triggered' : undefined) ??
      hasValidMoonStr
    );
    const moonWindowDates = hasMoonSupport && hasValidMoonStr ? rawMoonStr : undefined;
    const latencyStatus: 'acute_moon_triggered' | 'dormant_latent' =
      !hasMoonSupport || item.latencyStatus === 'dormant_latent'
        ? 'dormant_latent'
        : 'acute_moon_triggered';

    const rawMatchedScenario = item.matchedScenario || item.scenario || item.linkedScenario;

    return {
      id: item.id || `${prefix}-${Date.now()}-${idx + 1}`,
      title: item.title || item.eventTitle || item.name || `Event ${idx + 1}`,
      narrative: item.narrative || item.description || item.manifestation || 'Lived manifestation manufactured during this period.',
      probabilityScore: clampedProb,
      isHighProbability: clampedProb >= 60,
      portfolio: item.portfolio || item.category || 'Life',
      gateTrigger: item.gateTrigger || item.astrologicalRootCause || item.trigger || 'Active Dasha Lord + Nakshatra Gate Passage',
      hasMoonSupport,
      moonWindowDates,
      latencyStatus,
      matchedScenario: rawMatchedScenario ? String(rawMatchedScenario).trim() : undefined
    };
  }).sort((a, b) => {
    const aMoon = Boolean(a.hasMoonSupport);
    const bMoon = Boolean(b.hasMoonSupport);
    if (aMoon !== bMoon) return aMoon ? -1 : 1;
    return b.probabilityScore - a.probabilityScore;
  });
}

function parseEventsFromLlmResponse(rawText: string): {
  events: ManufacturedEventItem[];
  inferredEvents: ManufacturedEventItem[];
  scenarioNarrative: string;
} {
  let cleaned = (rawText || '').trim();
  
  // Strip markdown code fences if present (```json ... ```)
  if (cleaned.includes('```')) {
    cleaned = cleaned.replace(/```(?:json)?/gi, '').replace(/```/g, '').trim();
  }

  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  const firstBracket = cleaned.indexOf('[');
  const lastBracket = cleaned.lastIndexOf(']');

  let parsedData: any = null;

  if (firstBrace !== -1 && lastBrace !== -1) {
    try {
      parsedData = JSON.parse(cleaned.substring(firstBrace, lastBrace + 1));
    } catch {}
  }

  if (!parsedData && firstBracket !== -1 && lastBracket !== -1) {
    try {
      parsedData = JSON.parse(cleaned.substring(firstBracket, lastBracket + 1));
    } catch {}
  }

  if (!parsedData) {
    try {
      parsedData = JSON.parse(cleaned);
    } catch {}
  }

  const rawList: any[] = Array.isArray(parsedData)
    ? parsedData
    : Array.isArray(parsedData?.events)
    ? parsedData.events
    : Array.isArray(parsedData?.manufacturedEvents)
    ? parsedData.manufacturedEvents
    : [];

  const rawInferredList: any[] = Array.isArray(parsedData?.inferredEvents)
    ? parsedData.inferredEvents
    : Array.isArray(parsedData?.inferred_events)
    ? parsedData.inferred_events
    : Array.isArray(parsedData?.scenarioInferredEvents)
    ? parsedData.scenarioInferredEvents
    : [];

  const rawScenarioNarrative =
    parsedData?.scenarioNarrative ||
    parsedData?.scenario_narrative ||
    parsedData?.interpretativeNarrative ||
    parsedData?.narrativeSummary ||
    '';

  return {
    events: normalizeParsedEventList(rawList, 'evt'),
    inferredEvents: normalizeParsedEventList(rawInferredList, 'inf'),
    scenarioNarrative: typeof rawScenarioNarrative === 'string' ? rawScenarioNarrative.trim() : ''
  };
}

type EventEngineMode = 'standard' | 'classic';

function getScenarioMarker(index: number, style: 'numbers' | 'letters'): string {
  if (style === 'letters') {
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    if (index < letters.length) return `${letters[index]}.`;
    return `${letters[Math.floor(index / 26) - 1]}${letters[index % 26]}.`;
  }
  return `${index + 1}.`;
}

function formatScenariosList(drafts: string[], style: 'numbers' | 'letters'): string[] {
  const nonEmpty = drafts.map(d => d.trim()).filter(Boolean);
  return nonEmpty.map((entry, idx) => {
    const marker = getScenarioMarker(idx, style);
    if (/^(?:[0-9]+|[A-Za-z])[.)]\s+/.test(entry)) {
      return entry;
    }
    return `${marker} ${entry}`;
  });
}

export const EventManufacturingEngine: React.FC<EventManufacturingEngineProps> = ({
  personId,
  activeProfile,
  natalLagnaIdx,
  natalRashiIdx,
  selectedMonth,
  selectedYear,
  activeDashaHierarchy,
  flattenedD1,
  flattenedD9,
  transitPlacements,
  monthlyMoonSpans,
  monthlyGrahaSpans,
  geminiApiKey: propsGeminiApiKey,
  anthropicApiKey: propsAnthropicApiKey,
  onSnapshotChange
}) => {
  // 1. Dasha Hierarchy State: MD, AD, and Delivering Hand (PD or AD)
  const [selectedMd, setSelectedMd] = useState<string>(() => {
    return normalizeLordKey(activeDashaHierarchy.mahadasha) || 'Venus (Sukra)';
  });
  const [selectedAd, setSelectedAd] = useState<string>(() => {
    return normalizeLordKey(activeDashaHierarchy.antardasha) || 'Saturn (Sani)';
  });
  const [selectedHandKey, setSelectedHandKey] = useState<string>(() => {
    return normalizeLordKey(activeDashaHierarchy.pratyantardasha) || 'Mercury (Budha)';
  });

  // Keep in sync when user navigates to a different month
  useEffect(() => {
    setSelectedMd(normalizeLordKey(activeDashaHierarchy.mahadasha));
    setSelectedAd(normalizeLordKey(activeDashaHierarchy.antardasha));
    setSelectedHandKey(normalizeLordKey(activeDashaHierarchy.pratyantardasha));
  }, [activeDashaHierarchy.mahadasha, activeDashaHierarchy.antardasha, activeDashaHierarchy.pratyantardasha]);

  // All Lifetime Mahadashas available for selection
  const mdList = useMemo(() => {
    const timeline = calculateVimshottariTimelineForProfile(activeProfile);
    const seen = new Set<string>();
    const list: { key: string; label: string; startYear: string; endYear: string }[] = [];

    for (const [md] of timeline) {
      const key = normalizeLordKey(md);
      if (!seen.has(key)) {
        seen.add(key);
        const allForMd = timeline.filter(t => normalizeLordKey(t[0]) === key);
        const startY = allForMd[0]?.[3]?.slice(0, 4) || '';
        const endY = allForMd[allForMd.length - 1]?.[4]?.slice(0, 4) || '';
        list.push({
          key,
          label: `${toCleanEnglishPlanet(key)} MD (${startY}–${endY})`,
          startYear: startY,
          endYear: endY
        });
      }
    }

    const ALL_NINE = [
      'Saturn (Sani)', 'Mercury (Budha)', 'Ketu', 'Venus (Sukra)',
      'Sun (Surya)', 'Moon (Chandra)', 'Mars (Sevvai)', 'Rahu', 'Jupiter (Guru)'
    ];
    for (const l of ALL_NINE) {
      if (!seen.has(l)) {
        list.push({
          key: l,
          label: `${toCleanEnglishPlanet(l)} MD`,
          startYear: '',
          endYear: ''
        });
      }
    }

    return list;
  }, [activeProfile]);

  // All 9 Antardashas under the selected Mahadasha (in proper Vimshottari order)
  const adList = useMemo(() => {
    const timeline = calculateVimshottariTimelineForProfile(activeProfile);
    const seen = new Set<string>();
    const list: { key: string; label: string; startDate: string; endDate: string }[] = [];

    for (const [md, ad, pd, s, e] of timeline) {
      if (normalizeLordKey(md) === normalizeLordKey(selectedMd)) {
        const adKey = normalizeLordKey(ad);
        if (!seen.has(adKey)) {
          seen.add(adKey);
          const allForAd = timeline.filter(t => normalizeLordKey(t[0]) === normalizeLordKey(selectedMd) && normalizeLordKey(t[1]) === adKey);
          const start = allForAd[0]?.[3] || s;
          const end = allForAd[allForAd.length - 1]?.[4] || e;
          list.push({
            key: adKey,
            label: `${toCleanEnglishPlanet(adKey)} AD (${start.slice(0, 7)} to ${end.slice(0, 7)})`,
            startDate: start,
            endDate: end
          });
        }
      }
    }

    if (list.length < 9) {
      const ALL_NINE = [
        'Ketu', 'Venus (Sukra)', 'Sun (Surya)', 'Moon (Chandra)',
        'Mars (Sevvai)', 'Rahu', 'Jupiter (Guru)', 'Saturn (Sani)', 'Mercury (Budha)'
      ];
      const mdIdx = Math.max(0, ALL_NINE.findIndex(l => l.startsWith(selectedMd.split(' ')[0])));
      for (let i = 0; i < 9; i++) {
        const lord = ALL_NINE[(mdIdx + i) % 9];
        if (!seen.has(lord)) {
          list.push({
            key: lord,
            label: `${toCleanEnglishPlanet(lord)} AD`,
            startDate: '',
            endDate: ''
          });
        }
      }
    }

    return list;
  }, [activeProfile, selectedMd]);

  // EXACTLY NINE Pratyantardashas (PDs) under the selected MD and AD
  const ninePds = useMemo<DashaPdItem[]>(() => {
    const timeline = calculateVimshottariTimelineForProfile(activeProfile);
    const targetMonthStart = `${selectedYear}-${String(selectedMonth + 1).padStart(2, '0')}-01`;
    const targetMonthEnd = `${selectedYear}-${String(selectedMonth + 1).padStart(2, '0')}-${new Date(selectedYear, selectedMonth + 1, 0).getDate()}`;

    const matchedIntervals = timeline.filter(([md, ad]) =>
      normalizeLordKey(md) === normalizeLordKey(selectedMd) &&
      normalizeLordKey(ad) === normalizeLordKey(selectedAd)
    );

    const ALL_NINE = [
      'Ketu', 'Venus (Sukra)', 'Sun (Surya)', 'Moon (Chandra)',
      'Mars (Sevvai)', 'Rahu', 'Jupiter (Guru)', 'Saturn (Sani)', 'Mercury (Budha)'
    ];
    const adIdx = Math.max(0, ALL_NINE.findIndex(l => l.startsWith(selectedAd.split(' ')[0])));

    const list: DashaPdItem[] = [];

    for (let i = 0; i < 9; i++) {
      const expectedLord = ALL_NINE[(adIdx + i) % 9];
      const timelineEntry = matchedIntervals.find(t => normalizeLordKey(t[2]) === expectedLord);

      const start = timelineEntry ? timelineEntry[3] : '';
      const end = timelineEntry ? timelineEntry[4] : '';

      // Check if overlaps active month
      const isMonthActive = (start && end)
        ? (start <= targetMonthEnd && end >= targetMonthStart)
        : (normalizeLordKey(activeDashaHierarchy.pratyantardasha) === expectedLord &&
           normalizeLordKey(activeDashaHierarchy.antardasha) === normalizeLordKey(selectedAd) &&
           normalizeLordKey(activeDashaHierarchy.mahadasha) === normalizeLordKey(selectedMd));

      list.push({
        index: i + 1,
        pdLord: expectedLord,
        cleanName: toCleanEnglishPlanet(expectedLord),
        startDate: start,
        endDate: end,
        isMonthActive,
        isSelected: normalizeLordKey(selectedHandKey) === expectedLord
      });
    }

    return list;
  }, [activeProfile, selectedMd, selectedAd, selectedHandKey, selectedMonth, selectedYear, activeDashaHierarchy]);

  const handleSelectMd = (newMd: string) => {
    setSelectedMd(newMd);
    setSynthesisError(null);
    const timeline = calculateVimshottariTimelineForProfile(activeProfile);
    const matchingAds = timeline.filter(t => normalizeLordKey(t[0]) === newMd);
    const firstAd = matchingAds[0]?.[1] || newMd;
    setSelectedAd(firstAd);
    const matchingPds = matchingAds.filter(t => normalizeLordKey(t[1]) === firstAd);
    const firstPd = matchingPds[0]?.[2] || firstAd;
    setSelectedHandKey(firstPd);
  };

  const handleSelectAd = (newAd: string) => {
    setSelectedAd(newAd);
    setSynthesisError(null);
    const timeline = calculateVimshottariTimelineForProfile(activeProfile);
    const matchingPds = timeline.filter(t =>
      normalizeLordKey(t[0]) === selectedMd &&
      normalizeLordKey(t[1]) === newAd
    );
    const firstPd = matchingPds[0]?.[2] || newAd;
    setSelectedHandKey(firstPd);
  };

  const handleResetToActiveDasha = () => {
    setSelectedMd(normalizeLordKey(activeDashaHierarchy.mahadasha));
    setSelectedAd(normalizeLordKey(activeDashaHierarchy.antardasha));
    setSelectedHandKey(normalizeLordKey(activeDashaHierarchy.pratyantardasha));
    setSynthesisError(null);
  };

  // Per-Gate Evaluation Perspective State: Gate 0, Gate 1, Gate 2
  // Options: 'lagna' | 'rashi' | 'combined'
  const [gatePerspectives, setGatePerspectives] = useState<Record<number, GatePerspective>>({
    0: 'combined',
    1: 'combined',
    2: 'combined'
  });

  const handleSetGatePerspective = (gateIdx: number, mode: GatePerspective) => {
    setGatePerspectives(prev => ({
      ...prev,
      [gateIdx]: mode
    }));
  };

  // Model & Provider Selection (Google Gemini / Anthropic Claude / Local Qwen)
  const [selectedProvider, setSelectedProvider] = useState<LLMProviderId>('gemini_pro');
  
  // API Keys: Google Gemini & Anthropic Claude (synced with parent props and localStorage)
  const [geminiApiKey, setGeminiApiKey] = useState<string>(() => {
    return propsGeminiApiKey || (typeof window !== 'undefined' ? localStorage.getItem('astro_gemini_api_key') : '') || '';
  });
  const [anthropicApiKey, setAnthropicApiKey] = useState<string>(() => {
    return propsAnthropicApiKey || (typeof window !== 'undefined' ? localStorage.getItem('astro_anthropic_api_key') : '') || '';
  });

  React.useEffect(() => {
    if (propsGeminiApiKey && propsGeminiApiKey !== geminiApiKey) {
      setGeminiApiKey(propsGeminiApiKey);
    }
  }, [propsGeminiApiKey]);

  React.useEffect(() => {
    if (propsAnthropicApiKey && propsAnthropicApiKey !== anthropicApiKey) {
      setAnthropicApiKey(propsAnthropicApiKey);
    }
  }, [propsAnthropicApiKey]);

  const [isTestingGemini, setIsTestingGemini] = useState<boolean>(false);
  const [geminiTestFeedback, setGeminiTestFeedback] = useState<{ success: boolean; message: string } | null>(null);

  const [isTestingClaude, setIsTestingClaude] = useState<boolean>(false);
  const [claudeTestFeedback, setClaudeTestFeedback] = useState<{ success: boolean; message: string } | null>(null);

  const handleTestGemini = async () => {
    setIsTestingGemini(true);
    setGeminiTestFeedback(null);
    try {
      const res = await testGeminiConnection(geminiApiKey);
      setGeminiTestFeedback({
        success: !!res.success,
        message: res.success ? 'Active & Connected' : (res.error ? (res.error.includes('401') ? '401 Key Invalid' : res.error.slice(0, 32) + '...') : 'Failed')
      });
    } catch {
      setGeminiTestFeedback({ success: false, message: 'Ping Failed' });
    } finally {
      setIsTestingGemini(false);
    }
  };

  const handleTestClaude = async () => {
    setIsTestingClaude(true);
    setClaudeTestFeedback(null);
    try {
      const testModel = selectedProvider === 'claude_fable' ? 'claude-fable-5-1' : 'claude-sonnet-5-5';
      const res = await testClaudeConnection(anthropicApiKey, testModel);
      setClaudeTestFeedback({
        success: !!res.success,
        message: res.success ? `Active (${res.model || 'Connected'})` : (res.error ? res.error.slice(0, 32) + '...' : 'Failed')
      });
    } catch {
      setClaudeTestFeedback({ success: false, message: 'Ping Failed' });
    } finally {
      setIsTestingClaude(false);
    }
  };

  // Active Key for current selected provider
  const isCurrentProviderKeyConfigured = useMemo(() => {
    if (selectedProvider === 'gemini_pro') return !!geminiApiKey.trim();
    if (selectedProvider === 'claude_sonnet' || selectedProvider === 'claude_fable' || selectedProvider === 'claude_haiku') return !!anthropicApiKey.trim();
    return true; // local qwen does not need cloud key
  }, [selectedProvider, geminiApiKey, anthropicApiKey]);

  // Engine Mode: 'standard' (Gochara & Delivery Gates only) | 'classic' (Overlay: Natal Promise + Dasha Bhukti + Gochara + Scenarios)
  const [engineMode, setEngineMode] = useState<EventEngineMode>('standard');

  // Independent result buckets so both Standard and Classic views stay preserved and switchable
  const [standardEvents, setStandardEvents] = useState<ManufacturedEventItem[]>([]);
  const [standardModel, setStandardModel] = useState<string | null>(null);
  const [standardExecMs, setStandardExecMs] = useState<number | null>(null);

  const [classicEvents, setClassicEvents] = useState<ManufacturedEventItem[]>([]);
  const [classicInferredEvents, setClassicInferredEvents] = useState<ManufacturedEventItem[]>([]);
  const [classicNarrative, setClassicNarrative] = useState<string>('');
  const [classicScenarios, setClassicScenarios] = useState<string[]>([]);
  const [classicModel, setClassicModel] = useState<string | null>(null);
  const [classicExecMs, setClassicExecMs] = useState<number | null>(null);

  const [isSynthesizing, setIsSynthesizing] = useState<boolean>(false);
  const [synthesisSeconds, setSynthesisSeconds] = useState<number>(0);
  const [synthesisError, setSynthesisError] = useState<string | null>(null);

  // Active mode derived view values
  const manufacturedEvents = engineMode === 'classic' ? classicEvents : standardEvents;
  const inferredEvents = engineMode === 'classic' ? classicInferredEvents : [];
  const activeScenarioNarrative = engineMode === 'classic' ? classicNarrative : '';
  const submittedScenarios = engineMode === 'classic' ? classicScenarios : [];
  const lastSynthesizedModel = engineMode === 'classic' ? classicModel : standardModel;
  const lastExecutionTimeMs = engineMode === 'classic' ? classicExecMs : standardExecMs;

  // Classic-Only User Real-Life Scenarios / Questions Popup Modal State
  const [showScenarioModal, setShowScenarioModal] = useState<boolean>(false);
  const [scenarioStyle, setScenarioStyle] = useState<'numbers' | 'letters'>('numbers');
  const [scenarioDrafts, setScenarioDrafts] = useState<string[]>(['', '', '']);

  // Prompt Inspector Modal State
  const [showPromptModal, setShowPromptModal] = useState<boolean>(false);
  const [promptCopied, setPromptCopied] = useState<boolean>(false);
  const [showDownloadMenu, setShowDownloadMenu] = useState<boolean>(false);
  const [confirmClearEvents, setConfirmClearEvents] = useState<boolean>(false);

  // Per-Profile Monthly Interpretation Vault State (AES-256-GCM + Authenticator App)
  const [vaultEnabled, setVaultEnabled] = useState<boolean>(false);
  const [savedMonthlyRecords, setSavedMonthlyRecords] = useState<MonthlyInterpretationRecord[]>([]);
  const [isLoadingVault, setIsLoadingVault] = useState<boolean>(false);
  const [showSavedVaultPanel, setShowSavedVaultPanel] = useState<boolean>(false);
  const [unlockedTokens, setUnlockedTokens] = useState<Record<string, string>>({});
  const [vaultNotice, setVaultNotice] = useState<{ tone: 'success' | 'warning' | 'error'; text: string } | null>(null);
  const [authModal, setAuthModal] = useState<{
    mode: 'unlock' | 'delete';
    record: MonthlyInterpretationRecordMeta;
  } | null>(null);
  const [authMethod, setAuthMethod] = useState<'totp' | 'passphrase'>('totp');
  const [authCredential, setAuthCredential] = useState<string>('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [isAuthSubmitting, setIsAuthSubmitting] = useState<boolean>(false);
  const [previewUnlockedRecord, setPreviewUnlockedRecord] = useState<MonthlyInterpretationRecord | null>(null);

  const activeRecordId = buildMonthlyInterpretationId(selectedYear, selectedMonth, engineMode);
  const activeSavedRecord = useMemo(
    () => savedMonthlyRecords.find(r => r.id === activeRecordId) || null,
    [savedMonthlyRecords, activeRecordId]
  );
  const activeMonthStandardId = buildMonthlyInterpretationId(selectedYear, selectedMonth, 'standard');
  const activeMonthClassicId = buildMonthlyInterpretationId(selectedYear, selectedMonth, 'classic');
  const activeIsLocked = Boolean(
    activeSavedRecord?.isProtected &&
    !unlockedTokens[activeRecordId] &&
    manufacturedEvents.length === 0
  );
  const activeIsUnlockedProtected = Boolean(
    activeSavedRecord?.isProtected && (unlockedTokens[activeRecordId] || manufacturedEvents.length > 0)
  );

  // Hydrate helper for a record matching the currently selected month/year
  const hydrateRecordForCurrentMonth = (rec: MonthlyInterpretationRecord) => {
    const evs = Array.isArray(rec.events) ? rec.events : [];
    if (rec.mode === 'classic') {
      setClassicEvents(evs);
      setClassicInferredEvents(Array.isArray(rec.inferredEvents) ? rec.inferredEvents : []);
      setClassicNarrative(String(rec.scenarioNarrative || ''));
      setClassicScenarios(Array.isArray(rec.scenarios) ? rec.scenarios : []);
      setClassicModel(rec.model || null);
      setClassicExecMs(rec.executionTimeMs ?? null);
    } else {
      setStandardEvents(evs);
      setStandardModel(rec.model || null);
      setStandardExecMs(rec.executionTimeMs ?? null);
    }
  };

  // Load saved monthly interpretations & Authenticator status whenever profile/month/year changes
  useEffect(() => {
    let cancelled = false;
    // Clear in-memory decrypted content and session tokens immediately when switching profile/month/year
    setStandardEvents([]);
    setStandardModel(null);
    setStandardExecMs(null);
    setClassicEvents([]);
    setClassicInferredEvents([]);
    setClassicNarrative('');
    setClassicScenarios([]);
    setClassicModel(null);
    setClassicExecMs(null);
    setUnlockedTokens({});
    setConfirmClearEvents(false);
    setPreviewUnlockedRecord(null);
    setVaultNotice(null);

    const loadVault = async () => {
      if (!personId) return;
      setIsLoadingVault(true);
      try {
        const [listRes, statusRes] = await Promise.all([
          loadProfileMonthlyInterpretations(personId),
          getProfileVaultStatus(personId).catch(() => null)
        ]);
        if (cancelled) return;
        const enabled = Boolean(statusRes?.enabled ?? listRes.vaultEnabled);
        setVaultEnabled(enabled);
        const items: MonthlyInterpretationRecord[] = listRes.success ? listRes.items : [];
        setSavedMonthlyRecords(items);

        // Auto-hydrate unprotected records for the current month; protected ones remain locked until Authenticator unlock
        const stdRec = items.find((r: MonthlyInterpretationRecord) => r.id === activeMonthStandardId);
        if (stdRec && !stdRec.isProtected) {
          hydrateRecordForCurrentMonth(stdRec);
        }
        const clsRec = items.find((r: MonthlyInterpretationRecord) => r.id === activeMonthClassicId);
        if (clsRec && !clsRec.isProtected) {
          hydrateRecordForCurrentMonth(clsRec);
        }
      } finally {
        if (!cancelled) setIsLoadingVault(false);
      }
    };
    loadVault();

    return () => {
      cancelled = true;
    };
  }, [personId, selectedYear, selectedMonth, activeMonthStandardId, activeMonthClassicId]);

  // Timer & AbortController for active synthesis
  const timerRef = useRef<any>(null);
  const synthesisAbortRef = useRef<AbortController | null>(null);

  // 2. Compute the 3 Nakshatra Entry Gates with COMPLETE Planetary Passages (Transit + Spans + Natal)
  const gateDetails = useMemo<NakshatraGateInfo[]>(() => {
    return computeNakshatraGateDetails({
      deliveringHandKey: selectedHandKey,
      natalLagnaIdx,
      natalRashiIdx,
      selectedMonth,
      transitPlacements: transitPlacements || [],
      monthlyGrahaSpans: monthlyGrahaSpans || [],
      flattenedD1: flattenedD1 || [],
      monthlyMoonSpans: monthlyMoonSpans || []
    });
  }, [selectedHandKey, natalLagnaIdx, natalRashiIdx, transitPlacements, monthlyGrahaSpans, flattenedD1, monthlyMoonSpans, selectedMonth]);

  // 2B. Antardasha (AD) Pressure Chamber Dynamics coupled with PD Delivery Hand
  const adChamberDynamics = useMemo(() => {
    return computeADChamberDynamics({
      adLord: selectedAd,
      pdLord: selectedHandKey,
      natalLagnaIdx,
      natalRashiIdx,
      natalPlacements: flattenedD1 || [],
      transitPlacements: transitPlacements || [],
      monthlyMoonSpans: monthlyMoonSpans || []
    });
  }, [selectedAd, selectedHandKey, natalLagnaIdx, natalRashiIdx, flattenedD1, transitPlacements, monthlyMoonSpans]);

  // 2C. Special Vedic Window Events (Parivartana, Neecha Bhanga, Same-Sign Stations)
  const vedicSpecialEvents = useMemo(() => {
    const daysInMonth = new Date(selectedYear, selectedMonth + 1, 0).getDate();
    const mStr = String(selectedMonth + 1).padStart(2, '0');
    return analyzeVedicWindowEvents({
      startDateStr: `${selectedYear}-${mStr}-01`,
      endDateStr: `${selectedYear}-${mStr}-${String(daysInMonth).padStart(2, '0')}`,
      natalLagnaIdx,
      natalRashiIdx,
      flattenedNatalD1: (flattenedD1 || []).map((p: any) => ({
        body_name: p.body_name || '',
        rashi_name: p.rashi_name || ''
      }))
    });
  }, [selectedYear, selectedMonth, natalLagnaIdx, natalRashiIdx, flattenedD1]);

  // 2C-2. Layer 1 & Layer 2: Natal Promise + Dasha-Bhukti-PD Promise (used in CLASSIC mode ONLY)
  const natalPromiseEval = useMemo<NatalDashaPromiseEvaluation | null>(() => {
    try {
      const profileInput: NatalPersonProfileInput = {
        person_id: personId || activeProfile?.person_id || '001ME',
        person_name: activeProfile?.person_name,
        age: activeProfile?.age ?? null,
        date_of_birth: (activeProfile as any)?.date_of_birth,
        place_of_birth: (activeProfile as any)?.place_of_birth,
        birth_lagna: activeProfile?.birth_lagna || RASHI_LIST_META[natalLagnaIdx - 1]?.eng || 'Sagittarius',
        birth_rashi: activeProfile?.birth_rashi || RASHI_LIST_META[natalRashiIdx - 1]?.eng || 'Scorpio',
        birth_star: (activeProfile as any)?.birth_star || 'Anuradha',
        birth_star_pada: (activeProfile as any)?.birth_star_pada || 1,
        starting_dasha_lord: (activeProfile as any)?.starting_dasha_lord,
        dasha_balance_years: (activeProfile as any)?.dasha_balance_years,
        dasha_balance_months: (activeProfile as any)?.dasha_balance_months,
        dasha_balance_days: (activeProfile as any)?.dasha_balance_days,
        dasha_balance_text: (activeProfile as any)?.dasha_balance_text
      };

      const placements: NatalPlacementRow[] = [
        ...(flattenedD1 || []).map((p: any) => ({
          chart_type: 'D1',
          body_name: p.body_name || '',
          rashi_name: p.rashi_name || '',
          house_number: p.house_number,
          nakshatra_name: p.nakshatra_name,
          pada: p.pada,
          degree_sputa: p.degree_sputa,
          is_retrograde: Boolean(p.is_retrograde)
        })),
        ...(flattenedD9 || []).map((p: any) => ({
          chart_type: 'D9',
          body_name: p.body_name || '',
          rashi_name: p.rashi_name || '',
          house_number: p.house_number,
          nakshatra_name: p.nakshatra_name,
          pada: p.pada,
          degree_sputa: p.degree_sputa,
          is_retrograde: Boolean(p.is_retrograde)
        }))
      ];

      if (placements.length === 0) return null;

      const initial = evaluateNatalDashaPromise({
        personId: profileInput.person_id,
        profile: profileInput,
        placements
      });

      const targetMdNorm = normalizeLordKey(selectedMd);
      const targetAdNorm = normalizeLordKey(selectedAd);

      const mdIdx = initial.dashaTree.findIndex(
        m => normalizeLordKey(m.mdLord) === targetMdNorm || normalizeLordKey(m.cleanMdLord) === targetMdNorm
      );
      if (mdIdx === -1) return initial.evaluation;

      const adIdx = initial.dashaTree[mdIdx].antardashas.findIndex(
        a => normalizeLordKey(a.adLord) === targetAdNorm || normalizeLordKey(a.cleanAdLord) === targetAdNorm
      );
      const resolvedAdIdx = adIdx === -1 ? 0 : adIdx;

      return evaluateNatalDashaPromise({
        personId: profileInput.person_id,
        profile: profileInput,
        placements,
        selectedMdIndex: mdIdx,
        selectedAdIndex: resolvedAdIdx
      }).evaluation;
    } catch (err) {
      console.warn('Classic Natal Promise evaluation fallback:', err);
      return null;
    }
  }, [personId, activeProfile, natalLagnaIdx, natalRashiIdx, flattenedD1, flattenedD9, selectedMd, selectedAd]);

  // 2D. Sync Superset Snapshot upward whenever gate selections, Dasha, or synthesized events update
  useEffect(() => {
    if (!onSnapshotChange) return;
    const snap = buildEventManufacturingSnapshot({
      selectedMonth,
      selectedYear,
      natalLagnaIdx,
      natalRashiIdx,
      activeDashaHierarchy,
      flattenedD1: flattenedD1 || [],
      transitPlacements: transitPlacements || [],
      monthlyMoonSpans: monthlyMoonSpans || [],
      monthlyGrahaSpans: monthlyGrahaSpans || [],
      overrideMd: selectedMd,
      overrideAd: selectedAd,
      overrideHandKey: selectedHandKey,
      gatePerspectives,
      preSynthesizedEvents: manufacturedEvents,
      preSynthesizedModel: lastSynthesizedModel || undefined,
      vedicSpecialEvents
    });
    onSnapshotChange(snap);
  }, [
    onSnapshotChange,
    selectedMonth,
    selectedYear,
    natalLagnaIdx,
    natalRashiIdx,
    activeDashaHierarchy,
    flattenedD1,
    transitPlacements,
    monthlyMoonSpans,
    monthlyGrahaSpans,
    selectedMd,
    selectedAd,
    selectedHandKey,
    gatePerspectives,
    manufacturedEvents,
    lastSynthesizedModel,
    vedicSpecialEvents
  ]);

  // 3A. STANDARD Mode Prompt Builder (Gochara & Delivery Gates ONLY — NO Natal Promise overlay, NO Scenarios)
  const buildStandardPromptPayload = () => {
    const monthName = MONTH_NAMES[selectedMonth] || 'Active Month';
    const cleanHand = toCleanEnglishPlanet(selectedHandKey);
    const cleanMd = toCleanEnglishPlanet(selectedMd);
    const cleanAd = toCleanEnglishPlanet(selectedAd);

    return `You are an elite Classical Vedic Astrologer executing the "EVENT MANUFACTURING ENGINE — STANDARD MODE (GOCHARA & DELIVERY GATES)" under Parashara & Nadi timing laws.

[HORIZON & DELIVERING HAND IDENTIFICATION]
- Engine Mode: STANDARD (Gochara Transits & 3 Nakshatra Delivery Gates Only)
- Target Month: ${monthName} ${selectedYear}
- Ascendant (Lagna): ${RASHI_LIST_META[natalLagnaIdx - 1]?.eng || 'Sagittarius'} (House 1)
- Janma Rashi (Moon Sign): ${RASHI_LIST_META[natalRashiIdx - 1]?.eng || 'Scorpio'} (Janma Rashi)
- Selected Mahadasha (MD): ${cleanMd}
- Selected Antardasha (AD): ${cleanAd}
- Selected Delivering Hand (PD / Hand): ${cleanHand}
- Active Month Reference PD: ${toCleanEnglishPlanet(activeDashaHierarchy.pratyantardasha)}
- SELECTED DELIVERING HAND TARGET: ${cleanHand}

[ANTARDASHA (AD) PRESSURE CHAMBER & GOCHARA DYNAMICS: ${adChamberDynamics.adCleanName} IN ${adChamberDynamics.adNatalRashiName} (HOUSE ${adChamberDynamics.adNatalHouseFromLagna})]
- AD Natal Seat: House ${adChamberDynamics.adNatalHouseFromLagna} from Lagna, House ${adChamberDynamics.adNatalHouseFromRashi} from Moon (${adChamberDynamics.adNatalRashiName})
- Direct Gochara Conjunctions in Chamber: ${adChamberDynamics.directOccupants.length > 0 ? adChamberDynamics.directOccupants.map(o => `${o.cleanName}${o.dignity === 'exalted' ? ' [EXALTED / UCCHAM (+45 pts)]' : ''} (${o.pressurePoints > 0 ? `+${o.pressurePoints}` : o.pressurePoints} pts) - ${o.somaticInfluence}`).join(' | ') : 'Clear Chamber (No transits physically standing inside)'}
- Incoming Parashari Drishti (Aspects) on Chamber: ${adChamberDynamics.incomingAspects.length > 0 ? adChamberDynamics.incomingAspects.map(a => `${a.cleanName} [${a.aspectLabel} from H${a.sourceHouseFromLagna}] (${a.pressurePoints > 0 ? `+${a.pressurePoints}` : a.pressurePoints} pts) - ${a.karmicMechanism}`).join(' | ') : 'No direct Parashari aspects'}
- Net Chamber Energy State: ${adChamberDynamics.polarityLabel} (Net Score: ${adChamberDynamics.netScore > 0 ? `+${adChamberDynamics.netScore}` : adChamberDynamics.netScore} pts)
- Atmosphere & Manifestation Mode: ${adChamberDynamics.chamberAtmosphereNarrative}
- Lordship Houses Ruled by ${adChamberDynamics.adCleanName}: ${adChamberDynamics.ruledHouses.map(rh => `House ${rh.houseFromLagna} (${rh.rashiName}: Transits = ${rh.occupants.join(', ') || 'None'})`).join('; ')}
- Physical Delivery Coupling: Pent-up pressure accumulated in the ${adChamberDynamics.adCleanName} AD chamber discharges through ${adChamberDynamics.pdCleanName}'s 3 Nakshatra Gates, with primary venting via Gate: ${adChamberDynamics.peakVentingGate}.

[THE THREE NAKSHATRA ENTRY GATES FOR DELIVERING HAND: ${cleanHand}]
${gateDetails.map((g, idx) => {
  const pMode = gatePerspectives[idx] || 'combined';
  const pLabel = pMode === 'lagna'
    ? 'EVALUATED FROM LAGNA (Physical Body, Anatomy, Somatic Scars & Vulnerability)'
    : pMode === 'rashi'
    ? 'EVALUATED FROM JANMA RASHI (Psychological Fruition, Mental Perception & Fortunes)'
    : 'COMBINED DUAL SYNTHESIS (Lagna Somatic Vulnerability + Moon Experiential Fruition)';

  const grahasStr = g.activeGrahasInGate.length > 0
    ? g.activeGrahasInGate.map(gr => `${gr.name} [${gr.passageWindow || 'In Gate'}]`).join(', ')
    : 'None (Clear Gate)';

  return `Gate ${idx + 1}: ${g.nakshatraName} in ${g.rashiName}
- Chosen Evaluation Perspective: ${pLabel}
- House from Lagna: House ${g.houseFromLagna}
- House from Janma Rashi (Moon): House ${g.houseFromRashi}
- Anatomical Seat & Karakatwa: ${g.anatomicalSeat} — ${g.significations}
- Transiting Grahas & People Passing/Crashing in this Gate: ${grahasStr}
- Moon (Chandra) Acute Ignition Window: ${g.moonIngressWindow || 'Approx. 2.5-day lunar trigger'}
`;
}).join('\n')}

${vedicSpecialEvents.promptMarkdownBlock}

[CRITICAL PARASHARA REASONING LAWS FOR EVENT MANUFACTURING & MOON TIMING]
1. The Delivering Hand (${cleanHand}) acts as the executive delivery hand. Its 3 Nakshatras (${gateDetails.map(g => g.nakshatraName).join(', ')}) are the physical gates into the chart.
2. Transiting Grahas in an entry gate establish the structural potential.
3. [STRICT CHRONOLOGICAL IN-WINDOW CHANDRA (MOON) TRANSIT & 7TH-ASPECT LAW]:
   - INTERSECTION & 7TH-ASPECT RULE: Mark an event or Special Yoga (Parivartana / Station / Neecha Bhanga) as having Moon support ("hasMoonSupport": true, "latencyStatus": "acute_moon_triggered") ONLY when the Moon transits through OR casts a 7th direct aspect onto the involved sign(s) INSIDE that event's active date window!
   - NEVER CITE PRE-ACTIVATION OR POST-WINDOW MOON DATES AS ACTIVE TRIGGERS: If a Parivartana or Station begins later in the month (e.g., Nov 17–30) and the Moon crossed that sign earlier (e.g., Nov 10–11 before activation), DO NOT list the pre-activation dates in "moonWindowDates". List only Moon conjunctions or 7th-aspects occurring inside the active window! You may briefly note in narrative that earlier Moon passage was preparatory effort before activation.
   - NO IN-WINDOW MOON TRANSIT OR 7TH ASPECT ("hasMoonSupport": false, "latencyStatus": "dormant_latent", "moonWindowDates": null): Keep these cards in the SAME "events" list, assign lower-to-moderate probability (25%–55%), and EXPLICITLY state inside "narrative" that Moon neither transits nor casts a 7th aspect onto these signs during the active window—representing ongoing background effort/momentum that is less acutely felt externally.
4. Every gate has its chosen evaluation perspective (From Lagna = physical body & anatomy; From Janma = psychological fruition & fortune; Combined = dual synthesis).
5. EVALUATE SAME-SIGN MOTION STATIONS, PARIVARTANA & NEECHA BHANGA: Explicitly manufacture concrete event cards for any active Parivartana (Sign-Lord & Bhava mutual exchange), Debilitation / Neecha Bhanga reversal, and Retrograde <-> Direct same-sign motion shift listed above! Distinguish continuous effort across the window vs tangible fruition during in-window Moon transit/7th-aspect dates.
6. MANUFACTURE ALL POSSIBLE EVENTS (COMPREHENSIVE FULL INVENTORY):
   Do NOT restrict yourself to only 6 events! Generate an exhaustive, granular inventory of ALL possible events (generate 10 to 18+ specific events) that can manifest across all 7 life portfolios: Health, Work, Money, Life, Love, Friends, Trip. Include every possible physical, contractual, financial, anatomical, and relational consequence under the 3 Nakshatra entry gates, Special Yogas (Parivartana/Neecha Bhanga/Stations), and the AD Pressure Chamber.
7. MANDATORY ORDERING (ALL MOON-SUPPORTED IN-WINDOW CARDS FIRST, THEN NON-MOON CARDS):
   The "events" array MUST place ALL in-window Moon-supported/aspected cards ("hasMoonSupport": true, sorted descending by "probabilityScore" 95->60) AT THE TOP of the array, followed in the SAME list by active background-effort cards lacking an in-window Moon transit or 7th aspect ("hasMoonSupport": false, sorted descending by "probabilityScore" 55->25).
8. COMPLETE, CLEAR, UN-TRUNCATED DESCRIPTIONS:
   For each event, write a clear, detailed 2-to-4 sentence manifestation narrative explaining concretely what happens, how the event unfolds, and exact Moon timing without cutting off or using ellipses.
9. For each event, provide:
   - title: Direct headline of the event
   - narrative: Clear, complete, un-truncated manifestation description distinguishing active effort vs in-window Moon/7th-aspect fruition (or explicitly stating no Moon transit/aspect in window if hasMoonSupport is false)
   - probabilityScore: Integer probability (e.g. 70–95 for in-window Moon transit/7th-aspect triggers; 25–55 when no Moon transit/aspect overlaps the active window)
   - portfolio: Assign to one portfolio category from: Work, Life, Health, Money, Friends, Love, Trip
   - gateTrigger: The specific Nakshatra gate, chosen perspective, and planetary transit passage
   - hasMoonSupport: boolean (true ONLY if Moon transits or 7th-aspects the sign(s) INSIDE the active event date window)
   - moonWindowDates: string (only in-window Moon transit / 7th-aspect dates) if hasMoonSupport is true, or null
   - latencyStatus: "acute_moon_triggered" | "dormant_latent"

OUTPUT FORMAT REQUIREMENT:
Return ONLY a valid JSON object matching this schema:
{
  "deliveringHand": "${cleanHand}",
  "specialEventsOneLiner": "${vedicSpecialEvents.consolidatedOneLiner.replace(/"/g, "'")}",
  "events": [
    {
      "id": "evt-1",
      "title": "Specific event title",
      "narrative": "Complete, clear, un-truncated manifestation statement detailing what happens and timing.",
      "probabilityScore": 85,
      "portfolio": "Health | Work | Money | Life | Love | Friends | Trip",
      "gateTrigger": "Nakshatra gate + transit planet passage + evaluation perspective",
      "hasMoonSupport": true,
      "moonWindowDates": "${gateDetails[0]?.moonIngressWindow || 'Oct 6–8'}",
      "latencyStatus": "acute_moon_triggered"
    }
  ]
}`;
  };

  // 3B. CLASSIC Mode Prompt Builder (FULL OVERLAY: Layer 1 Natal Promise + Layer 2 Dasha-Bhukti-PD Promise + Layer 3 Gochara & Gates + Optional Scenarios & Full Narrative)
  const buildClassicPromptPayload = (scenariosList: string[]) => {
    const monthName = MONTH_NAMES[selectedMonth] || 'Active Month';
    const cleanHand = toCleanEnglishPlanet(selectedHandKey);
    const cleanMd = toCleanEnglishPlanet(selectedMd);
    const cleanAd = toCleanEnglishPlanet(selectedAd);
    const hasScenarios = scenariosList.length > 0;

    // Build Layer 1: Natal Promise & Full D1/D9 Summary
    let layer1NatalBlock = '[LAYER 1: NATAL PROMISE & FULL CHART STRUCTURE]\n- Natal Promise data unavailable for this profile; rely on Lagna, Moon, and Dasha placements provided.';
    let layer2DashaBlock = `[LAYER 2: RUNNING DASHA-BHUKTI-PD PROMISE]\n- MD: ${cleanMd} | AD: ${cleanAd} | Delivering Hand (PD): ${cleanHand}`;

    if (natalPromiseEval) {
      const ev = natalPromiseEval;
      const baselineLines = NATAL_ASPECT_ORDER.map(id => {
        const a = ev.baselineAspects[id];
        return `  * ${a.label}: ${a.score}% (${a.band}) — ${a.verdict} | Focus Houses: ${a.focusHousesSummary} | Vargas: ${a.vargaSummary} | Key Factors: ${a.keyFactors.slice(0, 4).join('; ')}`;
      }).join('\n');

      const d1Lines = Object.values(ev.planetsD1).map(p => {
        const flags: string[] = [];
        if (p.isRetro) flags.push('Retro');
        if (p.isCombust) flags.push('Combust');
        if (p.isDebilitated) flags.push(p.hasNeechaBhanga ? 'Debilitated+NeechaBhanga' : 'Debilitated');
        if (p.isVargottama) flags.push('Vargottama');
        const sb = p.shadbalaRatio != null ? `Shadbala ${p.shadbalaRatio.toFixed(2)} (${p.shadbalaStatus})` : 'Shadbala N/A';
        return `  * ${p.planet}: ${p.signName} (H${p.hLagna} from Lagna, H${p.hMoon} from Moon) ${p.degStr} | ${p.nakshatra} P${p.pada} | Dignity: ${p.dignity} | Owns: H${p.ownedHousesL.join('/H') || 'None'} | Nature: ${p.functionalNature} | D9: ${p.d9Sign} (H${p.d9House}, ${p.d9Dignity}) | SAV: ${p.savAtSeat} | ${sb}${flags.length ? ` | Flags: ${flags.join(', ')}` : ''} | Conjunct: ${p.conjunctWith.join(', ') || 'None'} | Incoming Aspects: ${p.incomingAspectors.join(', ') || 'None'}`;
      }).join('\n');

      const rajaYogas = (ev.yogasAndDoshas?.rajaYogas || []).slice(0, 8).map(y => y.name).join(', ') || 'None noted';
      const doshas = (ev.yogasAndDoshas?.doshas || []).slice(0, 8).map(d => `${d.name} (${d.status})`).join(', ') || 'None noted';
      const jaimini = (ev.jaiminiKarakas || []).slice(0, 5).map(k => `${k.rank}: ${k.planet} (${k.degStr}, H${k.hL})`).join(' | ');

      layer1NatalBlock = `[LAYER 1: NATAL PROMISE & FULL D1/D9 CHART BLUEPRINT (WHAT THE BIRTH CHART ALLOWS)]
- Lagna: ${ev.lagnaSign} | Janma Rashi: ${ev.moonSign} | Janma Star: ${ev.janmaStar}
- Natal Promise Scores (ZERO transits — permanent baseline capability):
${baselineLines}
- Full Natal D1 + D9 Planetary Positions:
${d1Lines}
- Key Yogas: ${rajaYogas}
- Key Doshas: ${doshas}
- Jaimini Karakas: ${jaimini || 'N/A'}${ev.karakamsa ? ` | Karakamsa: ${ev.karakamsa.signName} (L${ev.karakamsa.hL}/M${ev.karakamsa.hM}/D9 H${ev.karakamsa.hD9})` : ''}`;

      const formatLordBlock = (label: string, s: typeof ev.mdSummary, aspectsMap?: typeof ev.mdAspects) => {
        const aspectLine = aspectsMap
          ? NATAL_ASPECT_ORDER.map(id => `${aspectsMap[id].label}: ${aspectsMap[id].score}% (${aspectsMap[id].tone} — ${aspectsMap[id].verdict})`).join(' | ')
          : '';
        return `${label}: ${s.planet}
  - Natal Seat: ${s.signName} (H${s.hLagna} from Lagna, H${s.hMoon} from Moon) ${s.degStr}, ${s.nakshatra} P${s.pada}, Dignity: ${s.dignity}${s.isRetro ? ' [Retro]' : ''}${s.isCombust ? ' [Combust]' : ''}${s.isDebilitated ? (s.hasNeechaBhanga ? ' [Debilitated+NeechaBhanga]' : ' [Debilitated]') : ''}
  - Lordships (Houses Owned from Lagna): ${s.ownedHousesL.length ? `H${s.ownedHousesL.join(', H')}` : 'Nodal Axis'} | Functional Nature: ${s.functionalNature}
  - D9 Navamsa: ${s.d9Sign} (H${s.d9House}, ${s.d9Dignity})${s.isVargottama ? ' [Vargottama]' : ''} | SAV at Seat: ${s.savAtSeat}
  - Natal Conjunctions: ${s.conjunctWith.join(', ') || 'None'} | Natal Incoming Aspects: ${s.incomingAspectors.join(', ') || 'None'} | Natal Aspects Cast On Houses: ${s.aspectTargetsL.map(h => `H${h}`).join(', ') || 'None'}${aspectLine ? `\n  - Period Promise Scores: ${aspectLine}` : ''}`;
      };

      const matchingPdItem = ev.pdWalkthrough.find(
        w => normalizeLordKey(w.pdOption.pdLord) === normalizeLordKey(selectedHandKey) ||
             normalizeLordKey(w.pdOption.cleanPdLord) === normalizeLordKey(selectedHandKey)
      );

      const pdDetailBlock = matchingPdItem
        ? `${formatLordBlock('DELIVERING HAND — PRATYANTARDASHA (PD) LORD', matchingPdItem.pdSummary, matchingPdItem.aspectEvaluations)}
  - PD Overall Score & Tone: ${matchingPdItem.overallScore}% (${matchingPdItem.overallTone})
  - PD ↔ MD Sambandha: ${matchingPdItem.linkToMd.houseDistanceD1}th house distance | ${matchingPdItem.linkToMd.patternLabel} | ${matchingPdItem.linkToMd.friendshipLabel} — ${matchingPdItem.linkToMd.summary}
  - PD ↔ AD Sambandha: ${matchingPdItem.linkToAd.houseDistanceD1}th house distance | ${matchingPdItem.linkToAd.patternLabel} | ${matchingPdItem.linkToAd.friendshipLabel} — ${matchingPdItem.linkToAd.summary}
  - PD Headline Promise: ${matchingPdItem.headlineSummary}
  - Varga Highlights: ${matchingPdItem.vargaHighlights.join('; ') || 'None'}`
        : `DELIVERING HAND — PRATYANTARDASHA (PD) LORD: ${cleanHand}`;

      layer2DashaBlock = `[LAYER 2: RUNNING DASHA-BHUKTI-PD PROMISE (WHAT MD → AD → PD AUTHORIZE)]
${formatLordBlock('MAHADASHA (MD) LORD — MACRO SEASON', ev.mdSummary, ev.mdAspects)}

${formatLordBlock('ANTARDASHA (AD) LORD — SUB-PERIOD DRIVER', ev.adSummary, ev.adAspects)}
  - MD ↔ AD Sambandha: ${ev.mdAdSambandha.houseDistanceD1}th house distance | ${ev.mdAdSambandha.patternLabel} | ${ev.mdAdSambandha.friendshipLabel} | Mutual Link: ${ev.mdAdSambandha.mutualConnection} — ${ev.mdAdSambandha.summary}
  - AD Executive Promise: ${ev.adExecutiveSummary}

${pdDetailBlock}`;
    }

    const scenarioContextBlock = hasScenarios
      ? `

[USER'S PROVIDED SCENARIOS / QUESTIONS (CLASSIC ONLY — GIVEN REAL-LIFE CONTEXT)]
The native has shared these real-life situations/questions they are currently navigating. Treat stated situations strictly as FACTUAL GIVEN CONTEXT (do NOT dismiss or debate whether they are happening). Overlay these scenarios onto Layer 1 (Natal Promise), Layer 2 (MD/AD/PD Dasha-Bhukti authorization & Sambandha), and Layer 3 (Gochara transits, AD chamber, 3 Nakshatra gates, Special Yogas & Moon windows) to:
1. Build a rich, cohesive, COMPLETE, un-truncated multi-paragraph "scenarioNarrative" answering and weaving all 3 scenarios/questions together in plain, deeply interpretative language.
2. Produce concrete "inferredEvents" below the general events matching each scenario directly to planetary triggers and dates.
Provided Scenarios / Questions:
${scenariosList.map(s => `- ${s}`).join('\n')}`
      : '';

    const scenarioLawBlock = hasScenarios
      ? `
10. CLASSIC SCENARIO NARRATIVE & CONTEXT-MATCHED "inferredEvents" (BOTH REQUIRED):
    - Output a thorough, multi-paragraph "scenarioNarrative" (minimum 3-5 rich paragraphs, completely un-truncated) built directly around the user's scenarios/questions, clearly explaining:
      (a) what the Natal Promise (Layer 1) sets as baseline capacity/pattern,
      (b) what the active MD → AD → PD Dasha-Bhukti (Layer 2) currently authorizes or restricts,
      (c) how ${monthName} ${selectedYear} Gochara transits, aspects, Special Yogas, and Moon ignition windows (Layer 3) play out each scenario specifically with clear guidance and timing windows.
    - ALSO keep ALL 10 to 18+ detailed general events inside "events".
    - ALSO output a separate "inferredEvents" array (at least 1 to 3 concrete inferred events per user scenario) where every object includes "matchedScenario" referencing which scenario/question it addresses.`
      : '';

    const scenarioJsonSchemaBlock = hasScenarios
      ? `,
  "scenarioNarrative": "Full multi-paragraph interpretative narrative weaving together all provided user scenarios/questions through Layer 1 (Natal Promise), Layer 2 (MD/AD/PD Dasha-Bhukti), and Layer 3 (Gochara transits, aspects, gates & Moon timing). Write in complete, clear prose with paragraph breaks (\\n\\n). Do not truncate.",
  "inferredEvents": [
    {
      "id": "inf-1",
      "matchedScenario": "${(scenariosList[0] || '1. Current user scenario').replace(/"/g, "'")}",
      "title": "Scenario-matched inferred event title",
      "narrative": "Complete, detailed, un-truncated multi-sentence deduction linking Layer 1 Natal Promise + Layer 2 MD/AD/PD + Layer 3 transits/Moon windows directly to the user's scenario.",
      "probabilityScore": 84,
      "portfolio": "Work | Money | Life | Health | Love | Friends | Trip",
      "gateTrigger": "Natal promise link + MD/AD/PD link + Nakshatra gate + transit/aspect trigger",
      "hasMoonSupport": true,
      "moonWindowDates": "${gateDetails[0]?.moonIngressWindow || 'Oct 6–8'}",
      "latencyStatus": "acute_moon_triggered"
    }
  ]`
      : '';

    return `You are an elite Classical Vedic Astrologer executing the "EVENT MANUFACTURING ENGINE — CLASSIC OVERLAY MODE (NATAL PROMISE + DASHA BHUKTI + GOCHARA & GATES)" under full Parashara & Nadi timing laws.

Your interpretation MUST strictly follow the 3-Layer Classical Overlay hierarchy:
  • LAYER 1 (Natal Promise): What the birth chart permanently promises, allows, supports, or restricts.
  • LAYER 2 (Running Dasha-Bhukti-PD): What the current Mahadasha (MD), Antardasha (AD), and Delivering Hand (PD) lords — plus their Sambandha, dignity, lordships, and aspects — unlock right now.
  • LAYER 3 (Gochara Transits & Delivery Gates): How this month's transiting planets, aspects, AD Pressure Chamber, 3 Nakshatra Entry Gates, Special Yogas (Parivartana/Neecha Bhanga/Stations), and Chandra Moon windows deliver those promised themes into concrete events!
  Never predict an isolated transit event without interpreting how it interacts with the Natal Promise and running MD/AD/PD lords!

[HORIZON & TARGET PERIOD]
- Engine Mode: CLASSIC OVERLAY (Natal Promise → Dasha-Bhukti-PD → Gochara Transits & Gates${hasScenarios ? ' → User Scenarios' : ''})
- Target Month: ${monthName} ${selectedYear}

${layer1NatalBlock}

${layer2DashaBlock}

[LAYER 3A: ANTARDASHA (AD) PRESSURE CHAMBER & GOCHARA DYNAMICS: ${adChamberDynamics.adCleanName} IN ${adChamberDynamics.adNatalRashiName} (HOUSE ${adChamberDynamics.adNatalHouseFromLagna})]
- AD Natal Seat: House ${adChamberDynamics.adNatalHouseFromLagna} from Lagna, House ${adChamberDynamics.adNatalHouseFromRashi} from Moon (${adChamberDynamics.adNatalRashiName})
- Direct Gochara Conjunctions in Chamber: ${adChamberDynamics.directOccupants.length > 0 ? adChamberDynamics.directOccupants.map(o => `${o.cleanName}${o.dignity === 'exalted' ? ' [EXALTED / UCCHAM (+45 pts)]' : ''} (${o.pressurePoints > 0 ? `+${o.pressurePoints}` : o.pressurePoints} pts) - ${o.somaticInfluence}`).join(' | ') : 'Clear Chamber (No transits physically standing inside)'}
- Incoming Parashari Drishti (Aspects) on Chamber: ${adChamberDynamics.incomingAspects.length > 0 ? adChamberDynamics.incomingAspects.map(a => `${a.cleanName} [${a.aspectLabel} from H${a.sourceHouseFromLagna}] (${a.pressurePoints > 0 ? `+${a.pressurePoints}` : a.pressurePoints} pts) - ${a.karmicMechanism}`).join(' | ') : 'No direct Parashari aspects'}
- Net Chamber Energy State: ${adChamberDynamics.polarityLabel} (Net Score: ${adChamberDynamics.netScore > 0 ? `+${adChamberDynamics.netScore}` : adChamberDynamics.netScore} pts)
- Atmosphere & Manifestation Mode: ${adChamberDynamics.chamberAtmosphereNarrative}
- Lordship Houses Ruled by ${adChamberDynamics.adCleanName}: ${adChamberDynamics.ruledHouses.map(rh => `House ${rh.houseFromLagna} (${rh.rashiName}: Transits = ${rh.occupants.join(', ') || 'None'})`).join('; ')}
- Physical Delivery Coupling: Pent-up pressure accumulated in the ${adChamberDynamics.adCleanName} AD chamber discharges through ${adChamberDynamics.pdCleanName}'s 3 Nakshatra Gates, with primary venting via Gate: ${adChamberDynamics.peakVentingGate}.

[LAYER 3B: THE THREE NAKSHATRA ENTRY GATES FOR DELIVERING HAND: ${cleanHand}]
${gateDetails.map((g, idx) => {
  const pMode = gatePerspectives[idx] || 'combined';
  const pLabel = pMode === 'lagna'
    ? 'EVALUATED FROM LAGNA (Physical Body, Anatomy, Somatic Scars & Vulnerability)'
    : pMode === 'rashi'
    ? 'EVALUATED FROM JANMA RASHI (Psychological Fruition, Mental Perception & Fortunes)'
    : 'COMBINED DUAL SYNTHESIS (Lagna Somatic Vulnerability + Moon Experiential Fruition)';

  const grahasStr = g.activeGrahasInGate.length > 0
    ? g.activeGrahasInGate.map(gr => `${gr.name} [${gr.passageWindow || 'In Gate'}]`).join(', ')
    : 'None (Clear Gate)';

  return `Gate ${idx + 1}: ${g.nakshatraName} in ${g.rashiName}
- Chosen Evaluation Perspective: ${pLabel}
- House from Lagna: House ${g.houseFromLagna}
- House from Janma Rashi (Moon): House ${g.houseFromRashi}
- Anatomical Seat & Karakatwa: ${g.anatomicalSeat} — ${g.significations}
- Transiting Grahas & People Passing/Crashing in this Gate: ${grahasStr}
- Moon (Chandra) Acute Ignition Window: ${g.moonIngressWindow || 'Approx. 2.5-day lunar trigger'}
`;
}).join('\n')}

[LAYER 3C: SPECIAL MONTHLY TRANSIT YOGAS & STATIONS]
${vedicSpecialEvents.promptMarkdownBlock}${scenarioContextBlock}

[CRITICAL CLASSIC OVERLAY & EVENT MANUFACTURING LAWS]
1. ALWAYS START FROM NATAL PROMISE & DASHA-BHUKTI: For every event, ground WHY it can manifest in the native's chart by connecting (a) Natal Promise & D1/D9 strength, (b) MD/AD/PD lordships, dignity & Sambandha, and (c) the Gochara transit/aspect/gate triggering it in ${monthName} ${selectedYear}.
2. The Delivering Hand (${cleanHand}) acts as the executive delivery hand releasing the MD/AD promise through its 3 Nakshatras (${gateDetails.map(g => g.nakshatraName).join(', ')}).
3. [STRICT CHRONOLOGICAL IN-WINDOW CHANDRA (MOON) TRANSIT & 7TH-ASPECT LAW]:
   - Mark an event as "hasMoonSupport": true, "latencyStatus": "acute_moon_triggered" ONLY when the Moon transits through OR casts a 7th direct aspect onto the involved sign(s) INSIDE that event's active date window!
   - NEVER cite pre-activation or post-window Moon dates as active triggers.
   - If NO in-window Moon transit or 7th aspect overlaps the window, set "hasMoonSupport": false, "latencyStatus": "dormant_latent", "moonWindowDates": null, score 25–55, and state explicitly in narrative that Moon neither transits nor casts a 7th aspect during the active window.
4. Respect each gate's chosen evaluation perspective (From Lagna = physical body & anatomy; From Janma = psychological fruition & fortune; Combined = dual synthesis).
5. Explicitly manufacture concrete event cards for active Parivartana, Debilitation / Neecha Bhanga reversal, and Retrograde <-> Direct same-sign motion shifts overlaid onto the native's Dasha/Natal houses.
6. MANUFACTURE ALL POSSIBLE EVENTS (COMPREHENSIVE FULL INVENTORY): Generate 10 to 18+ specific events across all 7 life portfolios: Health, Work, Money, Life, Love, Friends, Trip.
7. MANDATORY ORDERING: ALL in-window Moon-supported/aspected cards ("hasMoonSupport": true, sorted descending 95->60) FIRST, followed by dormant/background-effort cards ("hasMoonSupport": false, sorted descending 55->25).
8. VERY DESCRIPTIVE, FULL, UN-TRUNCATED TEXT (MANDATORY): Do NOT cut off sentences, do NOT write terse 1-line blurbs, and do NOT summarize away nuance! For every event's "narrative", write a clear, detailed 3-to-5 sentence explanation covering: (i) the concrete real-world event manifestation, (ii) how the Natal Promise and MD/AD/PD Dasha lords authorize/color it, (iii) how the Gochara transit/aspect & Nakshatra gate execute it, and (iv) exact timing / Moon ignition vs background effort guidance.
9. For each event, provide: id, title, narrative, probabilityScore, portfolio, gateTrigger, hasMoonSupport, moonWindowDates, latencyStatus.${scenarioLawBlock}

OUTPUT FORMAT REQUIREMENT:
Return ONLY a valid JSON object matching this schema:
{
  "deliveringHand": "${cleanHand}",
  "specialEventsOneLiner": "${vedicSpecialEvents.consolidatedOneLiner.replace(/"/g, "'")}",
  "events": [
    {
      "id": "evt-1",
      "title": "Specific event title",
      "narrative": "Full, clear, detailed multi-sentence Classic explanation integrating Natal Promise, MD/AD/PD Dasha-Bhukti authorization, Gochara transit/aspect execution, and exact Moon timing window without truncating anything.",
      "probabilityScore": 86,
      "portfolio": "Health | Work | Money | Life | Love | Friends | Trip",
      "gateTrigger": "Natal Promise + MD/AD/PD Link + Nakshatra Gate + Transit/Aspect Trigger",
      "hasMoonSupport": true,
      "moonWindowDates": "${gateDetails[0]?.moonIngressWindow || 'Oct 6–8'}",
      "latencyStatus": "acute_moon_triggered"
    }
  ]${scenarioJsonSchemaBlock}
}`;
  };

  const activeScenariosForPrompt = useMemo(() => {
    if (engineMode !== 'classic') return [];
    if (classicScenarios.length > 0) return classicScenarios;
    return formatScenariosList(scenarioDrafts, scenarioStyle);
  }, [engineMode, classicScenarios, scenarioDrafts, scenarioStyle]);

  const promptPayload = useMemo(() => {
    if (engineMode === 'classic') {
      return buildClassicPromptPayload(activeScenariosForPrompt);
    }
    return buildStandardPromptPayload();
  }, [engineMode, selectedMonth, selectedYear, natalLagnaIdx, natalRashiIdx, selectedMd, selectedAd, selectedHandKey, activeDashaHierarchy, gateDetails, gatePerspectives, adChamberDynamics, vedicSpecialEvents, natalPromiseEval, activeScenariosForPrompt]);

  // Copy prompt helper
  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(promptPayload);
      setPromptCopied(true);
      setTimeout(() => setPromptCopied(false), 2000);
    } catch {}
  };

  // Save custom keys
  const handleSaveGeminiKey = (keyVal: string) => {
    const trimmed = keyVal.trim();
    setGeminiApiKey(trimmed);
    if (typeof window !== 'undefined') {
      localStorage.setItem('astro_gemini_api_key', trimmed);
    }
  };

  const handleSaveAnthropicKey = (keyVal: string) => {
    const trimmed = keyVal.trim();
    setAnthropicApiKey(trimmed);
    if (typeof window !== 'undefined') {
      localStorage.setItem('astro_anthropic_api_key', trimmed);
    }
  };

  const handleCancelSynthesis = () => {
    if (synthesisAbortRef.current) {
      try {
        synthesisAbortRef.current.abort();
      } catch {}
      synthesisAbortRef.current = null;
    }
    if (timerRef.current) {
      clearInterval(timerRef.current);
    }
    setIsSynthesizing(false);
    setSynthesisError('Synthesis request cancelled by user.');
  };

  const handleTriggerManufacture = () => {
    setSynthesisError(null);
    if (engineMode === 'classic') {
      // Classic mode opens the Scenario/Questions popup first
      setShowScenarioModal(true);
    } else {
      // Standard mode runs directly without scenarios
      handleSynthesizeEvents([], 'standard');
    }
  };

  const openScenarioModal = () => {
    setSynthesisError(null);
    setShowScenarioModal(true);
  };

  // Generic LLM Synthesis Execution supporting Gemini, Claude, and Ollama for both Standard & Classic modes
  const handleSynthesizeEvents = async (scenariosOverride?: string[], modeOverride?: EventEngineMode) => {
    if (synthesisAbortRef.current) {
      try {
        synthesisAbortRef.current.abort();
      } catch {}
    }
    const controller = new AbortController();
    synthesisAbortRef.current = controller;

    const targetMode: EventEngineMode = modeOverride || engineMode;
    const scenariosToUse = targetMode === 'classic'
      ? (scenariosOverride !== undefined ? scenariosOverride : classicScenarios)
      : [];
    const activePrompt = targetMode === 'classic'
      ? buildClassicPromptPayload(scenariosToUse)
      : buildStandardPromptPayload();

    const applyResults = (
      parsedEvents: ManufacturedEventItem[],
      parsedInferred: ManufacturedEventItem[],
      parsedNarrative: string,
      modelLabel: string,
      elapsedMs: number
    ) => {
      const initiatingProvider = resolveEventThreadProvider(modelLabel, selectedProvider);
      const taggedEvents = parsedEvents.map(ev => ({
        ...ev,
        initiatedByProvider: ev.initiatedByProvider || initiatingProvider
      }));
      const taggedInferred = parsedInferred.map(ev => ({
        ...ev,
        initiatedByProvider: ev.initiatedByProvider || initiatingProvider
      }));

      if (targetMode === 'classic') {
        setClassicEvents(taggedEvents);
        setClassicInferredEvents(taggedInferred);
        setClassicNarrative(parsedNarrative);
        setClassicScenarios(scenariosToUse);
        setClassicModel(modelLabel);
        setClassicExecMs(elapsedMs);
      } else {
        setStandardEvents(taggedEvents);
        setStandardModel(modelLabel);
        setStandardExecMs(elapsedMs);
      }

      // Persist immediately to the profile's monthly interpretations store (AES-256-GCM encrypted when Authenticator is paired)
      const monthLabel = `${MONTH_NAMES[selectedMonth]} ${selectedYear}`;
      const dashaLabel = `MD ${activeDashaHierarchy.mahadasha.split(' ')[0]} / AD ${activeDashaHierarchy.antardasha.split(' ')[0]} / PD ${toCleanEnglishPlanet(selectedHandKey)}`;
      saveProfileMonthlyInterpretation({
        personId,
        year: selectedYear,
        month: selectedMonth,
        monthLabel,
        mode: targetMode,
        model: modelLabel,
        executionTimeMs: elapsedMs,
        dashaLabel,
        events: taggedEvents,
        inferredEvents: targetMode === 'classic' ? taggedInferred : [],
        scenarioNarrative: targetMode === 'classic' ? parsedNarrative : '',
        scenarios: targetMode === 'classic' ? scenariosToUse : []
      })
        .then(res => {
          if (res?.success) {
            if (Array.isArray(res.items)) {
              setSavedMonthlyRecords(res.items);
            }
            if (typeof res.vaultEnabled === 'boolean') {
              setVaultEnabled(res.vaultEnabled);
            }
            if (res.unlockToken && res.savedRecord?.id) {
              setUnlockedTokens(prev => ({ ...prev, [res.savedRecord!.id]: res.unlockToken! }));
            }
            if (res.savedRecord?.isProtected) {
              setVaultNotice({
                tone: 'success',
                text: `${monthLabel} (${targetMode === 'classic' ? 'Classic' : 'Standard'}) encrypted & saved to ${personId}'s profile vault.`
              });
            } else {
              setVaultNotice({
                tone: 'warning',
                text: `${monthLabel} (${targetMode === 'classic' ? 'Classic' : 'Standard'}) saved to ${personId}'s profile. Pair Microsoft Authenticator in Settings to encrypt and protect it.`
              });
            }
          } else {
            setVaultNotice({
              tone: 'error',
              text: res?.error || 'Could not save this monthly interpretation to the profile.'
            });
          }
        })
        .catch(() => {
          setVaultNotice({
            tone: 'error',
            text: 'Could not save this monthly interpretation to the profile.'
          });
        });
    };

    setIsSynthesizing(true);
    setSynthesisError(null);
    setSynthesisSeconds(0);
    const startMs = Date.now();

    timerRef.current = setInterval(() => {
      setSynthesisSeconds(prev => prev + 1);
    }, 1000);

    try {
      let endpoint = '/api/llm/gemini';
      let payloadBody: any = { prompt: activePrompt };

      if (selectedProvider === 'local_qwen') {
        // 1. LOCAL QWEN (Ollama port 11434 on local machine)
        const localModel = (typeof window !== 'undefined' ? localStorage.getItem('astro_ollama_model') : '') || 'hf.co/gnanasreekar/vedic-qwen2.5-14b-GGUF:Q4_K_M';
        const localEndpoint = (typeof window !== 'undefined' ? localStorage.getItem('astro_ollama_endpoint') : '') || 'http://localhost:11434/api/generate';

        const reqBody = {
          model: localModel,
          prompt: activePrompt,
          stream: false,
          format: 'json',
          keep_alive: '5m',
          options: {
            temperature: 0.3,
            num_predict: targetMode === 'classic' ? 6000 : 3500,
            num_ctx: targetMode === 'classic' ? 12288 : 8192
          }
        };

        let res: Response;
        try {
          res = await fetch('/api/llm/ollama-generate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ endpoint: localEndpoint, ...reqBody }),
            signal: controller.signal
          }).catch((err) => {
            if (err?.name === 'AbortError' || controller.signal.aborted) throw err;
            return null as any;
          });

          if ((!res || res.status === 404) && !controller.signal.aborted) {
            res = await fetch(localEndpoint, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(reqBody),
              signal: controller.signal
            });
          }
        } catch (fetchErr: any) {
          if (fetchErr?.name === 'AbortError' || controller.signal.aborted) {
            throw fetchErr;
          }
          const msg = `Cannot connect to local Ollama on port 11434 (${fetchErr.message}). Please ensure Ollama is running locally with 'ollama serve' and model '${localModel}', or switch to Claude / Gemini above.`;
          setSynthesisError(msg);
          throw new Error(msg);
        }

        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          const errorMsg = data.error || `Ollama HTTP ${res.status}: Failed to generate from ${localModel}`;
          setSynthesisError(errorMsg);
          throw new Error(errorMsg);
        }

        const rawLlmText = data.response || data.text || '';
        const { events: parsedEvents, inferredEvents: parsedInferred, scenarioNarrative } = parseEventsFromLlmResponse(rawLlmText);
        if (parsedEvents.length === 0) {
          throw new Error(`Qwen responded, but returned an unparseable event list format. Raw output: ${rawLlmText.slice(0, 150)}...`);
        }

        applyResults(parsedEvents, parsedInferred, scenarioNarrative, `Local ${localModel} (Ollama)`, Date.now() - startMs);

      } else if (selectedProvider === 'claude_sonnet' || selectedProvider === 'claude_fable' || selectedProvider === 'claude_haiku') {
        // 2. ANTHROPIC CLAUDE (Sonnet, Fable 5.1, or Haiku)
        endpoint = '/api/llm/claude';
        const activeClaudeKey = (
          anthropicApiKey ||
          (typeof window !== 'undefined' ? localStorage.getItem('astro_anthropic_api_key') : '') ||
          ''
        ).trim();

        const activeClaudeModel = selectedProvider === 'claude_fable'
          ? 'claude-fable-5-1'
          : selectedProvider === 'claude_haiku'
          ? 'claude-haiku-5-5'
          : ((typeof window !== 'undefined' ? localStorage.getItem('astro_anthropic_model') : '') || 'claude-sonnet-5-5');

        payloadBody = {
          prompt: activePrompt,
          model: activeClaudeModel,
          apiKey: activeClaudeKey || undefined,
          maxTokens: 16000,
          thinkingMode: selectedProvider === 'claude_fable' ? 'auto' : undefined
        };

        const res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(activeClaudeKey ? { 'x-api-key': activeClaudeKey } : {})
          },
          body: JSON.stringify(payloadBody),
          signal: controller.signal
        });

        const data = await res.json().catch(() => ({}));
        if (!res.ok || data.error) {
          const errorMsg = data.error || `HTTP ${res.status}: Failed to reach Claude endpoint`;
          setSynthesisError(errorMsg);
          throw new Error(errorMsg);
        }

        const rawLlmText = data.text || '';
        const { events: parsedEvents, inferredEvents: parsedInferred, scenarioNarrative } = parseEventsFromLlmResponse(rawLlmText);
        if (parsedEvents.length === 0) {
          throw new Error('Claude responded, but returned an unparseable event list format. Inspect the prompt payload.');
        }

        applyResults(parsedEvents, parsedInferred, scenarioNarrative, data.model || activeClaudeModel, Date.now() - startMs);

      } else {
        // 3. GOOGLE GEMINI
        endpoint = '/api/llm/gemini';
        const activeGeminiKey = (
          geminiApiKey ||
          (typeof window !== 'undefined' ? localStorage.getItem('astro_gemini_api_key') : '') ||
          ''
        ).trim();

        const modelToUse = getPreferredGeminiModel();

        payloadBody = {
          prompt: activePrompt,
          model: modelToUse,
          apiKey: activeGeminiKey || undefined
        };

        const res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(activeGeminiKey ? { 'x-goog-api-key': activeGeminiKey, 'x-api-key': activeGeminiKey } : {})
          },
          body: JSON.stringify(payloadBody),
          signal: controller.signal
        });

        const data = await res.json().catch(() => ({}));
        if (!res.ok || data.error) {
          const errorMsg = data.error || `HTTP ${res.status}: Failed to reach Gemini endpoint`;
          setSynthesisError(errorMsg);
          throw new Error(errorMsg);
        }

        const rawLlmText = data.text || '';
        const { events: parsedEvents, inferredEvents: parsedInferred, scenarioNarrative } = parseEventsFromLlmResponse(rawLlmText);
        if (parsedEvents.length === 0) {
          throw new Error('Gemini responded, but returned an unparseable event list format. Inspect the prompt payload.');
        }

        applyResults(parsedEvents, parsedInferred, scenarioNarrative, data.model || modelToUse, Date.now() - startMs);
      }
    } catch (err: any) {
      if (err?.name === 'AbortError' || controller.signal.aborted) {
        setSynthesisError('Synthesis request cancelled by user.');
      } else {
        console.error('Event Manufacturing Engine Synthesis Error:', err);
      }
    } finally {
      if (synthesisAbortRef.current === controller) {
        synthesisAbortRef.current = null;
      }
      if (timerRef.current) {
        clearInterval(timerRef.current);
      }
      setIsSynthesizing(false);
    }
  };

  const activeProviderName = useMemo(() => {
    if (selectedProvider === 'gemini_pro') return 'Gemini';
    if (selectedProvider === 'claude_fable') return 'Claude Fable 5.1';
    if (selectedProvider === 'claude_sonnet') return 'Claude Sonnet';
    if (selectedProvider === 'claude_haiku') return 'Claude Haiku';
    if (selectedProvider === 'local_qwen') return 'Qwen';
    return 'LLM';
  }, [selectedProvider]);

  // Shared context passed into per-event clarification threads
  const clarificationContext: EventClarificationContext = useMemo(() => {
    const monthLabel = `${MONTH_NAMES[selectedMonth]} ${selectedYear}`;
    const dashaLabel = `MD ${activeDashaHierarchy.mahadasha.split(' ')[0]} / AD ${activeDashaHierarchy.antardasha.split(' ')[0]} / PD ${toCleanEnglishPlanet(selectedHandKey)}`;
    return {
      personName: activeProfile?.person_name || 'Native',
      birthLagna: RASHI_LIST_META[natalLagnaIdx - 1]?.eng || activeProfile?.birth_lagna || 'Sagittarius',
      janmaRashi: RASHI_LIST_META[natalRashiIdx - 1]?.eng || activeProfile?.birth_rashi || 'Scorpio',
      monthLabel,
      dashaLabel,
      engineMode,
      submittedScenarios: engineMode === 'classic' ? classicScenarios : undefined,
      adChamberSummary: `${adChamberDynamics.adCleanName} in ${adChamberDynamics.adNatalRashiName} (H${adChamberDynamics.adNatalHouseFromLagna}) — ${adChamberDynamics.polarityLabel} (${adChamberDynamics.netScore} pts)`
    };
  }, [
    selectedMonth,
    selectedYear,
    activeDashaHierarchy.mahadasha,
    activeDashaHierarchy.antardasha,
    selectedHandKey,
    activeProfile?.person_name,
    activeProfile?.birth_lagna,
    activeProfile?.birth_rashi,
    natalLagnaIdx,
    natalRashiIdx,
    engineMode,
    classicScenarios,
    adChamberDynamics.adCleanName,
    adChamberDynamics.adNatalRashiName,
    adChamberDynamics.adNatalHouseFromLagna,
    adChamberDynamics.polarityLabel,
    adChamberDynamics.netScore
  ]);

  const handleEventThreadUpdated = (
    eventKind: 'manifested' | 'inferred',
    eventId: string,
    provider: EventThreadProvider,
    nextThread: EventClarificationTurn[]
  ) => {
    const patchEvent = (ev: ManufacturedEventItem): ManufacturedEventItem =>
      ev.id === eventId
        ? {
            ...ev,
            initiatedByProvider: ev.initiatedByProvider || provider,
            clarificationThread: nextThread
          }
        : ev;

    let nextEvents = engineMode === 'classic' ? classicEvents : standardEvents;
    let nextInferred = engineMode === 'classic' ? classicInferredEvents : [];

    if (eventKind === 'inferred' && engineMode === 'classic') {
      nextInferred = classicInferredEvents.map(patchEvent);
      setClassicInferredEvents(nextInferred);
    } else if (engineMode === 'classic') {
      nextEvents = classicEvents.map(patchEvent);
      setClassicEvents(nextEvents);
    } else {
      nextEvents = standardEvents.map(patchEvent);
      setStandardEvents(nextEvents);
    }

    const monthLabel = `${MONTH_NAMES[selectedMonth]} ${selectedYear}`;
    const dashaLabel = `MD ${activeDashaHierarchy.mahadasha.split(' ')[0]} / AD ${activeDashaHierarchy.antardasha.split(' ')[0]} / PD ${toCleanEnglishPlanet(selectedHandKey)}`;
    const activeModelLabel = engineMode === 'classic' ? classicModel : standardModel;
    const activeExecMs = engineMode === 'classic' ? classicExecMs : standardExecMs;

    void saveProfileMonthlyInterpretation({
      personId,
      year: selectedYear,
      month: selectedMonth,
      monthLabel,
      mode: engineMode,
      model: activeModelLabel,
      executionTimeMs: activeExecMs,
      dashaLabel,
      events: nextEvents,
      inferredEvents: engineMode === 'classic' ? nextInferred : [],
      scenarioNarrative: engineMode === 'classic' ? classicNarrative : '',
      scenarios: engineMode === 'classic' ? classicScenarios : []
    })
      .then(res => {
        if (res?.success) {
          if (Array.isArray(res.items)) {
            setSavedMonthlyRecords(res.items);
          }
          if (res.unlockToken && res.savedRecord?.id) {
            setUnlockedTokens(prev => ({ ...prev, [res.savedRecord!.id]: res.unlockToken! }));
          }
        }
      })
      .catch(() => {
        // Keep thread visible in memory even if background save fails
      });
  };

  // Generate complete report data payload for export
  const getReportPayload = (): EventEngineReportData => {
    return {
      personName: activeProfile?.person_name || 'Native',
      personId: personId || activeProfile?.person_id || '001ME',
      birthLagna: RASHI_LIST_META[natalLagnaIdx - 1]?.eng || activeProfile?.birth_lagna || 'Sagittarius',
      janmaRashi: RASHI_LIST_META[natalRashiIdx - 1]?.eng || activeProfile?.birth_rashi || 'Scorpio',
      selectedMonth,
      selectedYear,
      monthName: MONTH_NAMES[selectedMonth] || 'Active Month',
      mahadasha: toCleanEnglishPlanet(selectedMd),
      antardasha: toCleanEnglishPlanet(selectedAd),
      pratyantardasha: toCleanEnglishPlanet(selectedHandKey),
      dashaStartDate: activeDashaHierarchy.startDate,
      dashaEndDate: activeDashaHierarchy.endDate,
      deliveringHand: toCleanEnglishPlanet(selectedHandKey),
      engineMode,
      gates: gateDetails.map((g, idx) => ({
        nakshatraName: g.nakshatraName,
        rashiName: g.rashiName,
        houseFromLagna: g.houseFromLagna,
        houseFromRashi: g.houseFromRashi,
        anatomicalSeat: g.anatomicalSeat,
        significations: g.significations,
        perspective: gatePerspectives[idx] || 'combined',
        activeGrahas: g.activeGrahasInGate.map(gr => ({
          name: gr.name,
          passageWindow: gr.passageWindow,
          isExalted: gr.isExalted
        })),
        moonIngressWindow: g.moonIngressWindow
      })),
      events: manufacturedEvents,
      userScenarios: engineMode === 'classic' && classicScenarios.length > 0 ? classicScenarios : undefined,
      scenarioNarrative: engineMode === 'classic' && classicNarrative ? classicNarrative : undefined,
      inferredEvents: engineMode === 'classic' && classicInferredEvents.length > 0 ? classicInferredEvents : undefined,
      adChamber: {
        adLord: adChamberDynamics.adCleanName,
        seat: `${adChamberDynamics.adNatalRashiName} (House ${adChamberDynamics.adNatalHouseFromLagna})`,
        conjunctions: adChamberDynamics.directOccupants.map(o => `${o.cleanName}${o.dignity === 'exalted' ? ' [EXALTED]' : ''} (${o.pressurePoints > 0 ? `+${o.pressurePoints}` : o.pressurePoints} pts)`),
        aspects: adChamberDynamics.incomingAspects.map(a => `${a.cleanName} (${a.aspectLabel} from H${a.sourceHouseFromLagna}) [${a.pressurePoints > 0 ? `+${a.pressurePoints}` : a.pressurePoints} pts]`),
        polarityLabel: adChamberDynamics.polarityLabel,
        netScore: adChamberDynamics.netScore,
        narrative: adChamberDynamics.chamberAtmosphereNarrative
      },
      modelUsed: lastSynthesizedModel || activeProviderName,
      executionTimeMs: lastExecutionTimeMs || undefined
    };
  };

  const handleDownloadPdf = () => {
    const reportData = getReportPayload();
    exportEventEnginePdf(reportData);
  };

  const handleDownloadHtml = () => {
    const reportData = getReportPayload();
    exportEventEngineHtml(reportData);
  };

  const clearInMemoryMode = (modeToClear: EventEngineMode) => {
    if (modeToClear === 'classic') {
      setClassicEvents([]);
      setClassicInferredEvents([]);
      setClassicNarrative('');
      setClassicScenarios([]);
      setClassicModel(null);
      setClassicExecMs(null);
    } else {
      setStandardEvents([]);
      setStandardModel(null);
      setStandardExecMs(null);
    }
  };

  const openAuthModalForRecord = (mode: 'unlock' | 'delete', record: MonthlyInterpretationRecordMeta) => {
    setAuthModal({ mode, record });
    setAuthMethod('totp');
    setAuthCredential('');
    setAuthError(null);
  };

  const handleLockActiveRecord = async (recordId: string, modeToLock: EventEngineMode) => {
    const token = unlockedTokens[recordId];
    if (token) {
      await lockMonthlyInterpretation(token);
    }
    setUnlockedTokens(prev => {
      const next = { ...prev };
      delete next[recordId];
      return next;
    });
    clearInMemoryMode(modeToLock);
    setVaultNotice({
      tone: 'success',
      text: 'Interpretation locked. Authenticator verification is required to view or delete it.'
    });
  };

  const handleProtectSavedRecord = async (record: MonthlyInterpretationRecordMeta) => {
    setVaultNotice(null);
    const res = await protectMonthlyInterpretation(personId, record.id);
    if (res.success && Array.isArray(res.items)) {
      setSavedMonthlyRecords(res.items);
      if (record.year === selectedYear && record.month === selectedMonth) {
        clearInMemoryMode(record.mode);
      }
      setVaultNotice({
        tone: 'success',
        text: `${record.monthLabel} (${record.mode === 'classic' ? 'Classic' : 'Standard'}) is now encrypted and locked with Authenticator.`
      });
    } else {
      setVaultNotice({
        tone: 'error',
        text: res.error || 'Could not protect this saved interpretation.'
      });
    }
  };

  const handleSubmitAuthModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authModal) return;
    const cleaned = authMethod === 'totp' ? authCredential.replace(/\D/g, '').slice(0, 6) : authCredential.trim();
    if (authMethod === 'totp' && cleaned.length !== 6) {
      setAuthError('Enter the 6-digit code from your Authenticator app.');
      return;
    }
    if (authMethod === 'passphrase' && !cleaned) {
      setAuthError('Enter your recovery passphrase.');
      return;
    }

    setIsAuthSubmitting(true);
    setAuthError(null);
    try {
      if (authModal.mode === 'unlock') {
        const res = await unlockMonthlyInterpretation({
          personId,
          recordId: authModal.record.id,
          method: authMethod,
          credential: cleaned
        });
        if (!res.success || !res.item) {
          setAuthError(res.error || 'Authenticator verification failed.');
          return;
        }
        if (res.unlockToken) {
          setUnlockedTokens(prev => ({ ...prev, [authModal.record.id]: res.unlockToken! }));
        }
        if (res.item.year === selectedYear && res.item.month === selectedMonth) {
          setEngineMode(res.item.mode);
          hydrateRecordForCurrentMonth(res.item);
        } else {
          setPreviewUnlockedRecord(res.item);
        }
        setVaultNotice({
          tone: 'success',
          text: `Unlocked ${res.item.monthLabel} (${res.item.mode === 'classic' ? 'Classic' : 'Standard'}).`
        });
        setAuthModal(null);
      } else {
        const res = await deleteMonthlyInterpretation({
          personId,
          recordId: authModal.record.id,
          method: authMethod,
          credential: cleaned,
          unlockToken: unlockedTokens[authModal.record.id]
        });
        if (!res.success) {
          setAuthError(res.error || 'Authenticator verification failed.');
          return;
        }
        if (Array.isArray(res.items)) {
          setSavedMonthlyRecords(res.items);
        }
        setUnlockedTokens(prev => {
          const next = { ...prev };
          delete next[authModal.record.id];
          return next;
        });
        if (authModal.record.year === selectedYear && authModal.record.month === selectedMonth) {
          clearInMemoryMode(authModal.record.mode);
        }
        if (previewUnlockedRecord?.id === authModal.record.id) {
          setPreviewUnlockedRecord(null);
        }
        setVaultNotice({
          tone: 'success',
          text: `Deleted ${authModal.record.monthLabel} (${authModal.record.mode === 'classic' ? 'Classic' : 'Standard'}) after Authenticator verification.`
        });
        setAuthModal(null);
      }
    } finally {
      setIsAuthSubmitting(false);
    }
  };

  const handleRequestDeleteRecord = (record: MonthlyInterpretationRecordMeta) => {
    if (record.isProtected || vaultEnabled) {
      openAuthModalForRecord('delete', record);
    } else {
      handleDeleteUnprotectedRecord(record);
    }
  };

  const handleDeleteUnprotectedRecord = async (record: MonthlyInterpretationRecordMeta) => {
    const res = await deleteMonthlyInterpretation({
      personId,
      recordId: record.id
    });
    if (res.success && Array.isArray(res.items)) {
      setSavedMonthlyRecords(res.items);
      if (record.year === selectedYear && record.month === selectedMonth) {
        clearInMemoryMode(record.mode);
      }
      if (previewUnlockedRecord?.id === record.id) {
        setPreviewUnlockedRecord(null);
      }
      setVaultNotice({
        tone: 'success',
        text: `Deleted ${record.monthLabel} (${record.mode === 'classic' ? 'Classic' : 'Standard'}) from ${personId}'s profile.`
      });
    } else if (res.requiresAuth) {
      openAuthModalForRecord('delete', record);
    } else {
      setVaultNotice({
        tone: 'error',
        text: res.error || 'Could not delete saved interpretation.'
      });
    }
  };

  const handleClearManufacturedEvents = () => {
    if (activeSavedRecord) {
      if (activeSavedRecord.isProtected || vaultEnabled) {
        setConfirmClearEvents(false);
        openAuthModalForRecord('delete', activeSavedRecord);
        return;
      }
      handleDeleteUnprotectedRecord(activeSavedRecord);
      setSynthesisError(null);
      setConfirmClearEvents(false);
      return;
    }
    clearInMemoryMode(engineMode);
    setSynthesisError(null);
    setConfirmClearEvents(false);
  };

  return (
    <div className="glass-panel border-purple-500/35 rounded-2xl p-5 sm:p-6 space-y-5">
      {/* HEADER: TITLE & CORE CONTROLS */}
      <div className="glass-header-slab rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <div className="glass-control p-2 rounded-xl border-purple-500/40 text-purple-700 dark:text-purple-300">
              <Zap className="w-5 h-5 fill-current animate-pulse" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white tracking-wide flex items-center gap-2">
                <span>Event Manufacturing Engine</span>
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-purple-500/15 text-purple-800 dark:text-purple-300 border border-purple-500/35">
                  Nadi &amp; Parashara Gates
                </span>
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Delivering Hand ({toCleanEnglishPlanet(selectedHandKey)}) + 3 Entry Gates + Graha Ingress Passages = Direct Event Manufacture in LLM.
              </p>
            </div>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Download Report Dropdown (PDF / HTML) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowDownloadMenu(prev => !prev)}
              className="glass-control flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-slate-800 dark:text-slate-200 font-bold text-xs transition cursor-pointer active:scale-95"
              title="Download Event Manufacturing Engine Report as PDF or HTML"
            >
              <Download className="w-3.5 h-3.5 text-cyan-700 dark:text-cyan-400" />
              <span>Download Report</span>
              <ChevronDown className="w-3 h-3 text-slate-500 dark:text-slate-400" />
            </button>

            {showDownloadMenu && (
              <>
                <div
                  className="fixed inset-0 z-20"
                  onClick={() => setShowDownloadMenu(false)}
                />
                <div className="glass-panel absolute right-0 mt-1.5 w-56 rounded-xl p-1.5 z-30 space-y-1">
                  <button
                    type="button"
                    onClick={() => {
                      setShowDownloadMenu(false);
                      handleDownloadPdf();
                    }}
                    className="w-full text-left px-3 py-2 rounded-lg text-xs font-bold text-slate-800 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 flex items-center gap-2.5 transition cursor-pointer"
                  >
                    <div className="p-1.5 rounded-md bg-rose-500/20 text-rose-700 dark:text-rose-400">
                      <FileText className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="font-extrabold text-slate-900 dark:text-white">Download PDF Report</div>
                      <div className="text-[10px] text-slate-600 dark:text-slate-400 font-normal">Formatted print report with charts</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowDownloadMenu(false);
                      handleDownloadHtml();
                    }}
                    className="w-full text-left px-3 py-2 rounded-lg text-xs font-bold text-slate-800 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 flex items-center gap-2.5 transition cursor-pointer"
                  >
                    <div className="p-1.5 rounded-md bg-amber-500/20 text-amber-700 dark:text-amber-400">
                      <FileCode className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="font-extrabold text-slate-900 dark:text-white">Download HTML Report</div>
                      <div className="text-[10px] text-slate-600 dark:text-slate-400 font-normal">Standalone responsive document</div>
                    </div>
                  </button>
                </div>
              </>
            )}
          </div>

          {/* Prompt Inspector */}
          <button
            type="button"
            onClick={() => setShowPromptModal(true)}
            className="glass-control flex items-center gap-1.5 px-3 py-1.5 rounded-xl border-purple-500/40 text-purple-800 dark:text-purple-300 font-bold text-xs transition cursor-pointer active:scale-95"
            title="Inspect complete raw prompt payload generated by the engine that gets posted to LLM"
          >
            <Eye className="w-3.5 h-3.5 text-purple-700 dark:text-purple-400" />
            <span>Inspect Prompt</span>
          </button>

          {/* Model Selector */}
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-slate-600 dark:text-slate-300 font-semibold">Model:</span>
            <select
              value={selectedProvider}
              onChange={e => setSelectedProvider(e.target.value as LLMProviderId)}
              className="glass-control text-purple-800 dark:text-purple-300 font-bold text-xs rounded-xl px-2.5 py-1.5 focus:outline-none focus:border-purple-400 cursor-pointer"
            >
              <option value="gemini_pro" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">Google Gemini 2.5 Flash / Pro</option>
              <option value="claude_fable" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">Anthropic Claude Fable 5.1</option>
              <option value="claude_sonnet" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">Anthropic Claude 3.5 Sonnet</option>
              <option value="local_qwen" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">Local Qwen (Ollama)</option>
            </select>
          </div>

          {/* INLINE KEY CONTROLS (EXACTLY MATCHING MONTHLY VIEW & PREDICTION STUDIO) */}
          {selectedProvider === 'gemini_pro' && (
            <div className="glass-control flex items-center gap-1.5 px-2.5 py-1 rounded-xl border-purple-500/40 text-[11px]">
              <Key className="w-3 h-3 text-amber-600 dark:text-amber-400" />
              <input
                type="password"
                value={geminiApiKey}
                onChange={(e) => {
                  const val = e.target.value.trim();
                  setGeminiApiKey(val);
                  localStorage.setItem('astro_gemini_api_key', val);
                }}
                placeholder="Paste Gemini API Key..."
                className="bg-transparent text-amber-800 dark:text-amber-200 w-32 focus:outline-none font-mono text-[10px] placeholder:text-slate-400 dark:placeholder:text-slate-500"
                title="Enter your Google Gemini API Key from aistudio.google.com/apikey"
              />
              <button
                type="button"
                onClick={handleTestGemini}
                disabled={isTestingGemini}
                className="px-2 py-0.5 rounded bg-cyan-600 hover:bg-cyan-500 dark:bg-cyan-500 dark:hover:bg-cyan-400 text-white dark:text-slate-950 font-bold text-[10px] transition cursor-pointer flex items-center gap-1 disabled:opacity-50"
                title="Fire a test query ping to verify your Gemini API key"
              >
                {isTestingGemini ? <RefreshCw className="w-2.5 h-2.5 animate-spin" /> : <span>⚡</span>}
                <span>{isTestingGemini ? 'Testing...' : 'Test Key'}</span>
              </button>
              {geminiTestFeedback && (
                <span
                  className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded ${
                    geminiTestFeedback.success
                      ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-500/35'
                      : 'bg-rose-500/15 text-rose-800 dark:text-rose-300 border border-rose-500/35'
                  }`}
                  title={geminiTestFeedback.message}
                >
                  {geminiTestFeedback.message}
                </span>
              )}
            </div>
          )}

          {(selectedProvider === 'claude_sonnet' || selectedProvider === 'claude_fable' || selectedProvider === 'claude_haiku') && (
            <div className="glass-control flex items-center gap-1.5 px-2.5 py-1 rounded-xl border-amber-500/40 text-[11px]">
              <Key className="w-3 h-3 text-amber-600 dark:text-amber-400" />
              <input
                type="password"
                value={anthropicApiKey}
                onChange={(e) => {
                  const val = e.target.value.trim();
                  setAnthropicApiKey(val);
                  localStorage.setItem('astro_anthropic_api_key', val);
                }}
                placeholder="Paste Claude API Key..."
                className="bg-transparent text-amber-800 dark:text-amber-200 w-32 focus:outline-none font-mono text-[10px] placeholder:text-slate-400 dark:placeholder:text-slate-500"
                title="Enter your Anthropic Claude API Key (stored in localStorage)"
              />
              <button
                type="button"
                onClick={handleTestClaude}
                disabled={isTestingClaude}
                className="glass-btn-primary px-2 py-0.5 rounded text-slate-950 font-bold text-[10px] transition cursor-pointer flex items-center gap-1 disabled:opacity-50"
                title="Fire a test query ping to verify your Claude API key"
              >
                {isTestingClaude ? <RefreshCw className="w-2.5 h-2.5 animate-spin" /> : <span>⚡</span>}
                <span>{isTestingClaude ? 'Testing...' : 'Test Key'}</span>
              </button>
              {claudeTestFeedback && (
                <span
                  className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded ${
                    claudeTestFeedback.success
                      ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-500/35'
                      : 'bg-rose-500/15 text-rose-800 dark:text-rose-300 border border-rose-500/35'
                  }`}
                  title={claudeTestFeedback.message}
                >
                  {claudeTestFeedback.message}
                </span>
              )}
            </div>
          )}

          {selectedProvider === 'local_qwen' && (
            <div className="glass-control flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] text-cyan-800 dark:text-cyan-300 font-mono">
              <Cpu className="w-3.5 h-3.5 text-cyan-700 dark:text-cyan-400" />
              <span className="text-[10px]">Ollama Local :11434 (No Key Needed)</span>
            </div>
          )}

          {/* Mode Switcher: STANDARD vs CLASSIC right next to Manufacture Events in LLM */}
          <div
            className="glass-segmented inline-flex items-center p-0.5 rounded-xl border border-purple-500/35"
            role="group"
            aria-label="Event Engine Mode"
          >
            <button
              type="button"
              onClick={() => {
                setEngineMode('standard');
                setSynthesisError(null);
                setConfirmClearEvents(false);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer flex items-center gap-1.5 ${
                engineMode === 'standard'
                  ? 'bg-slate-800 dark:bg-slate-200 text-white dark:text-slate-950 shadow'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
              title="Standard: Only considers Gochara transits & 3 Nakshatra Delivery Gates (no scenarios)"
            >
              <span>Standard</span>
              {standardEvents.length > 0 && (
                <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-700 dark:text-emerald-300">
                  {standardEvents.length}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setEngineMode('classic');
                setSynthesisError(null);
                setConfirmClearEvents(false);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer flex items-center gap-1.5 ${
                engineMode === 'classic'
                  ? 'bg-purple-600 text-white shadow'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
              title="Classic Overlay: Considers Natal Promise + Dasha Bhukti + Gochara transits + your 3 scenarios & narrative"
            >
              <Sparkles className="w-3 h-3" />
              <span>Classic</span>
              {classicEvents.length > 0 && (
                <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-amber-400/25 text-amber-200">
                  {classicEvents.length}{classicInferredEvents.length > 0 ? `+${classicInferredEvents.length}` : ''}
                </span>
              )}
            </button>
          </div>

          {/* Primary Action Button: MANUFACTURE EVENTS IN LLM */}
          {isSynthesizing && (
            <button
              type="button"
              onClick={handleCancelSynthesis}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/50 text-rose-800 dark:text-rose-200 font-bold text-xs transition cursor-pointer active:scale-95"
            >
              <XCircle className="w-3.5 h-3.5" />
              <span>Cancel Request</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleTriggerManufacture}
            disabled={isSynthesizing}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 via-indigo-600 to-amber-500 hover:from-purple-500 hover:to-amber-400 text-white font-extrabold text-xs transition shadow-lg shadow-purple-600/30 cursor-pointer active:scale-95 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSynthesizing ? 'animate-spin' : ''}`} />
            <span className="tabular-nums">
              {isSynthesizing
                ? `Synthesizing ${engineMode === 'classic' ? 'Classic' : 'Standard'} (${synthesisSeconds}s)...`
                : `Manufacture Events in LLM`}
            </span>
          </button>
        </div>
      </div>

      {/* MODE EXPLANATION BAR */}
      <div className="glass-subpanel rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        {engineMode === 'classic' ? (
          <div className="flex flex-wrap items-center gap-2 text-purple-900 dark:text-purple-200">
            <span className="font-black uppercase tracking-wider px-2 py-0.5 rounded bg-purple-500/20 border border-purple-500/40">
              Classic Mode
            </span>
            <span className="font-medium">
              Overlay: <strong>Layer 1 Natal Promise</strong> (D1/D9/Yogas/SAV) &rarr; <strong>Layer 2 Dasha-Bhukti-PD Promise</strong> (MD/AD/PD seats, lordships &amp; Sambandha) &rarr; <strong>Layer 3 Gochara &amp; Delivery Gates</strong> + <strong>Your Scenarios &amp; Full Narrative</strong>.
            </span>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2 text-slate-700 dark:text-slate-300">
            <span className="font-black uppercase tracking-wider px-2 py-0.5 rounded bg-slate-500/15 border border-slate-500/35 text-slate-900 dark:text-slate-100">
              Standard Mode
            </span>
            <span className="font-medium">
              Only considers <strong>Gochara transits, AD Pressure Chamber &amp; 3 Nakshatra Delivery Gates</strong> (no Natal Promise overlay, no scenarios).
            </span>
          </div>
        )}
      </div>

      {/* PROFILE VAULT STATUS & SAVED MONTHLY INTERPRETATIONS BAR */}
      <div className="glass-subpanel rounded-xl px-3.5 py-2.5 space-y-2.5 text-[11px]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg font-bold border ${
                vaultEnabled
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-800 dark:text-emerald-300'
                  : 'bg-amber-500/15 border-amber-500/40 text-amber-800 dark:text-amber-300'
              }`}
            >
              {vaultEnabled ? <Lock className="w-3 h-3" /> : <ShieldAlert className="w-3 h-3" />}
              <span>
                {vaultEnabled
                  ? `Authenticator Vault Active for ${personId}`
                  : `Authenticator Not Paired for ${personId} (Pair in Settings to Encrypt)`}
              </span>
            </span>
            {vaultNotice && (
              <span
                className={`text-[11px] font-medium ${
                  vaultNotice.tone === 'success'
                    ? 'text-emerald-700 dark:text-emerald-300'
                    : vaultNotice.tone === 'warning'
                    ? 'text-amber-800 dark:text-amber-300'
                    : 'text-rose-700 dark:text-rose-300'
                }`}
              >
                {vaultNotice.text}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setShowSavedVaultPanel(prev => !prev)}
            className="glass-control inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold text-slate-800 dark:text-slate-200 cursor-pointer"
          >
            <Lock className="w-3 h-3 text-purple-600 dark:text-purple-400" />
            <span>
              Saved Interpretations ({isLoadingVault ? '…' : savedMonthlyRecords.length})
            </span>
            {showSavedVaultPanel ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>
        </div>

        {showSavedVaultPanel && (
          <div className="pt-2 border-t border-slate-300/60 dark:border-slate-700/60 space-y-1.5">
            {savedMonthlyRecords.length === 0 ? (
              <p className="text-slate-600 dark:text-slate-400 text-[11px]">
                No monthly interpretations stored for <strong>{personId}</strong> yet. Run Standard or Classic to save automatically.
              </p>
            ) : (
              savedMonthlyRecords.map(rec => {
                const isCurrentMonthRec = rec.year === selectedYear && rec.month === selectedMonth;
                const isUnlocked = Boolean(unlockedTokens[rec.id]);
                return (
                  <div
                    key={rec.id}
                    className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg border ${
                      isCurrentMonthRec
                        ? 'bg-purple-500/10 border-purple-500/40'
                        : 'bg-white/40 dark:bg-slate-900/40 border-slate-300/60 dark:border-slate-700/60'
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="font-bold text-slate-900 dark:text-white">{rec.monthLabel}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-black uppercase ${
                          rec.mode === 'classic'
                            ? 'bg-purple-600/20 text-purple-800 dark:text-purple-300 border border-purple-500/40'
                            : 'bg-slate-500/20 text-slate-800 dark:text-slate-200 border border-slate-500/35'
                        }`}
                      >
                        {rec.mode}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                          rec.isProtected
                            ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-500/35'
                            : 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/35'
                        }`}
                      >
                        {rec.isProtected ? <Lock className="w-2.5 h-2.5" /> : <Unlock className="w-2.5 h-2.5" />}
                        <span>{rec.isProtected ? (isUnlocked ? 'Encrypted · Unlocked' : 'Encrypted · Locked') : 'Unprotected'}</span>
                      </span>
                      <span className="text-slate-600 dark:text-slate-400 font-mono text-[10px]">
                        {rec.eventCount} events{rec.inferredCount > 0 ? ` + ${rec.inferredCount} inferred` : ''}
                      </span>
                      {isCurrentMonthRec && (
                        <span className="text-[10px] font-bold text-purple-700 dark:text-purple-300">● Active Month</span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {rec.isProtected && !isUnlocked && (
                        <button
                          type="button"
                          onClick={() => openAuthModalForRecord('unlock', rec)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-purple-600 hover:bg-purple-500 text-white text-[10.5px] font-bold cursor-pointer transition"
                        >
                          <Unlock className="w-3 h-3" />
                          <span>Unlock</span>
                        </button>
                      )}
                      {rec.isProtected && isUnlocked && isCurrentMonthRec && (
                        <button
                          type="button"
                          onClick={() => handleLockActiveRecord(rec.id, rec.mode)}
                          className="glass-control inline-flex items-center gap-1 px-2 py-1 rounded-md text-slate-700 dark:text-slate-200 text-[10.5px] font-bold cursor-pointer transition"
                        >
                          <Lock className="w-3 h-3" />
                          <span>Lock</span>
                        </button>
                      )}
                      {!rec.isProtected && vaultEnabled && (
                        <button
                          type="button"
                          onClick={() => handleProtectSavedRecord(rec)}
                          className="glass-control inline-flex items-center gap-1 px-2 py-1 rounded-md border-emerald-500/40 text-emerald-800 dark:text-emerald-300 text-[10.5px] font-bold cursor-pointer transition"
                        >
                          <Lock className="w-3 h-3" />
                          <span>Protect</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleRequestDeleteRecord(rec)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-rose-500/12 hover:bg-rose-500/22 border border-rose-500/35 text-rose-700 dark:text-rose-300 text-[10.5px] font-bold cursor-pointer transition"
                        title={rec.isProtected || vaultEnabled ? 'Delete (Authenticator required)' : 'Delete saved interpretation'}
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>{rec.isProtected || vaultEnabled ? 'Delete (Auth)' : 'Delete'}</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* ERROR BANNER IF LLM CALL RETURNED AN ERROR */}
      {synthesisError && (
        <div className="bg-rose-500/15 dark:bg-rose-950/60 border border-rose-500/60 p-3.5 rounded-xl space-y-2.5 text-rose-900 dark:text-rose-200 text-xs animate-shake">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <span className="font-extrabold text-slate-900 dark:text-white">{activeProviderName} Generation Error:</span>
              <p className="font-mono text-[11.5px] text-rose-800 dark:text-rose-300 leading-snug">{synthesisError}</p>
              {(synthesisError.includes('503') || synthesisError.includes('demand') || synthesisError.includes('UNAVAILABLE')) && (
                <p className="text-[11px] text-amber-800 dark:text-amber-300 font-semibold mt-1">
                  💡 Google Gemini servers are experiencing temporary high demand spikes. You can switch to Anthropic Claude 3.5 Sonnet below to synthesize immediately, or retry.
                </p>
              )}
            </div>
          </div>
          <div className="pt-2 border-t border-rose-500/30 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleSynthesizeEvents()}
                className="px-3 py-1 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-bold text-[11px] transition cursor-pointer"
              >
                ↻ Retry Now
              </button>

              {selectedProvider !== 'claude_sonnet' && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedProvider('claude_sonnet');
                    setSynthesisError(null);
                    setTimeout(() => handleSynthesizeEvents(), 100);
                  }}
                  className="glass-btn-primary px-3 py-1 rounded-lg text-slate-950 font-extrabold text-[11px] transition cursor-pointer flex items-center gap-1"
                >
                  <Cpu className="w-3 h-3" />
                  <span>Switch to Claude Sonnet &amp; Generate</span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handleTestGemini}
              disabled={isTestingGemini}
              className="glass-control px-3 py-1 rounded-lg text-slate-800 dark:text-slate-200 font-semibold text-[11px] cursor-pointer disabled:opacity-50"
            >
              {isTestingGemini ? 'Testing Key...' : 'Test Key Connection'}
            </button>
          </div>
        </div>
      )}

      {/* SPECIAL EVENTS ONE-LINER IN EVENT ENGINE */}
      <div className="glass-subpanel border-purple-500/35 rounded-xl p-3 text-xs space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-extrabold text-amber-800 dark:text-amber-300 text-[10.5px] uppercase tracking-wider flex items-center gap-1.5">
            <Zap className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            <span>Month Parivartana, Neecha Bhanga &amp; Vakra↔Direct One-Liner ({MONTH_NAMES[selectedMonth]} {selectedYear})</span>
          </span>
          <div className="flex items-center gap-1.5 text-[10px] font-bold tabular-nums">
            <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-800 dark:text-amber-200 border border-amber-500/35">
              {vedicSpecialEvents.parivartanaYogas.length} Parivartana
            </span>
            <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border border-emerald-500/35">
              {vedicSpecialEvents.debilitationEvents.length} Neecha Bhanga
            </span>
            <span className="px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-800 dark:text-purple-200 border border-purple-500/35">
              {vedicSpecialEvents.sameSignStations.length} Stations
            </span>
          </div>
        </div>
        <p className="text-slate-800 dark:text-slate-100 font-medium leading-relaxed">{vedicSpecialEvents.consolidatedOneLiner}</p>
      </div>

      {/* SECTION 1: DELIVERING HAND & DASHA SELECTION (MD, AD, ALL 9 PDS) */}
      <div className="glass-panel rounded-2xl p-4 space-y-3.5">
        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-300/60 dark:border-slate-700/60 pb-3">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-amber-700 dark:text-amber-400" />
            <h3 className="text-xs md:text-sm font-extrabold text-slate-900 dark:text-white uppercase tracking-wider">
              1. Delivering Hand &amp; Dasha Selection (MD &bull; AD &bull; All 9 PDs)
            </h3>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleResetToActiveDasha}
              className="glass-control flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white text-[11px] font-semibold transition cursor-pointer"
              title={`Reset to active period of ${MONTH_NAMES[selectedMonth]} ${selectedYear}`}
            >
              <RefreshCw className="w-3 h-3 text-cyan-700 dark:text-cyan-400" />
              <span>Reset to Active Month</span>
            </button>
            <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-lg glass-subpanel text-[11px] font-mono">
              <span className="text-slate-600 dark:text-slate-400">Current Target:</span>
              <span className="text-amber-800 dark:text-amber-300 font-bold">{toCleanEnglishPlanet(selectedHandKey)} Hand</span>
            </div>
          </div>
        </div>

        {/* Dropdowns Row: Lifetime Mahadasha (MD) + Antardasha (AD) + Evaluate AD Hand Toggle */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {/* MD Dropdown */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase">
              <span>Mahadasha (MD)</span>
              <span className="text-[10px] text-purple-700 dark:text-purple-400 font-mono">Lifetime Timeline</span>
            </div>
            <select
              value={selectedMd}
              onChange={(e) => handleSelectMd(e.target.value)}
              className="w-full glass-control focus:border-purple-500 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white font-medium focus:outline-none transition cursor-pointer"
            >
              {mdList.map(md => (
                <option key={md.key} value={md.key} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                  {md.label} {md.startYear && md.endYear ? `(${md.startYear} – ${md.endYear})` : ''}
                </option>
              ))}
            </select>
          </div>

          {/* AD Dropdown */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase">
              <span>Antardasha (AD)</span>
              <span className="text-[10px] text-cyan-700 dark:text-cyan-400 font-mono">Saral Delivery Hand</span>
            </div>
            <select
              value={selectedAd}
              onChange={(e) => handleSelectAd(e.target.value)}
              className="w-full glass-control focus:border-cyan-500 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white font-medium focus:outline-none transition cursor-pointer"
            >
              {adList.map(ad => (
                <option key={ad.key} value={ad.key} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                  {ad.label} {ad.startDate && ad.endDate ? `(${ad.startDate} to ${ad.endDate})` : ''}
                </option>
              ))}
            </select>
          </div>

          {/* AD Carrier as Delivering Hand Option */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase">
              <span>Macro Delivery Carrier</span>
              <span className="text-[10px] text-amber-700 dark:text-amber-400 font-mono">AD Level Hand</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedHandKey(selectedAd);
                setSynthesisError(null);
              }}
              className={`w-full px-3 py-2 rounded-xl text-xs font-bold transition flex items-center justify-between border cursor-pointer ${
                normalizeLordKey(selectedHandKey) === normalizeLordKey(selectedAd)
                  ? 'bg-cyan-500/20 dark:bg-cyan-900/50 border-cyan-500 text-slate-900 dark:text-white ring-2 ring-cyan-500/35 shadow-md'
                  : 'glass-control text-slate-800 dark:text-slate-200'
              }`}
            >
              <div className="flex items-center gap-1.5 truncate">
                <span className="text-[9px] uppercase px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-800 dark:text-cyan-300 border border-cyan-500/40">
                  AD Hand
                </span>
                <span className="truncate">{toCleanEnglishPlanet(selectedAd)}</span>
              </div>
              {normalizeLordKey(selectedHandKey) === normalizeLordKey(selectedAd) ? (
                <span className="text-[10px] text-cyan-800 dark:text-cyan-300 font-mono flex items-center gap-0.5">
                  <Zap className="w-3 h-3 fill-current" /> Active Hand
                </span>
              ) : (
                <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">Select</span>
              )}
            </button>
          </div>
        </div>

        {/* ALL NINE PRATYANTARDASHAS (PDS) SLIDE */}
        <div className="space-y-2 pt-2 border-t border-slate-300/60 dark:border-slate-700/60">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 uppercase tracking-wider">
              <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              <span>All 9 Pratyantardashas (PDs) in {toCleanEnglishPlanet(selectedAd)} AD:</span>
            </label>
            <div className="flex items-center gap-3 text-[11px] text-slate-600 dark:text-slate-400">
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse"></span>
                <span>Active in {MONTH_NAMES[selectedMonth]} {selectedYear}</span>
              </span>
              <span className="text-slate-400 dark:text-slate-600">&bull;</span>
              <span>Click any PD to set Delivering Hand</span>
            </div>
          </div>

          {/* Slide container: scrolls horizontally on small screens, 9-column grid on large screens */}
          <div className="overflow-x-auto pb-1 scrollbar-thin">
            <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-9 gap-2 min-w-[650px] lg:min-w-0">
              {ninePds.map(pd => {
                const isSelected = normalizeLordKey(selectedHandKey) === normalizeLordKey(pd.pdLord);
                return (
                  <button
                    key={pd.pdLord}
                    type="button"
                    onClick={() => {
                      setSelectedHandKey(pd.pdLord);
                      setSynthesisError(null);
                    }}
                    title={`${pd.pdLord} PD${pd.startDate && pd.endDate ? ` (${pd.startDate} to ${pd.endDate})` : ''} - Click to set as Delivering Hand`}
                    className={`p-2.5 rounded-xl border text-left transition cursor-pointer flex flex-col justify-between relative group ${
                      isSelected
                        ? 'bg-purple-500/20 dark:bg-purple-900/60 border-purple-500 text-slate-900 dark:text-white ring-2 ring-purple-500/45 shadow-lg'
                        : pd.isMonthActive
                        ? 'glass-subpanel border-amber-500/60 text-slate-900 dark:text-slate-100 hover:border-amber-500'
                        : 'glass-subpanel text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {/* Top Row: Index and Active Indicator */}
                    <div className="flex items-center justify-between mb-1.5 w-full">
                      <span className={`text-[9px] font-mono font-bold px-1 py-0.2 rounded tabular-nums ${
                        isSelected
                          ? 'bg-purple-500/25 text-purple-800 dark:text-purple-200'
                          : pd.isMonthActive
                          ? 'bg-amber-500/20 text-amber-800 dark:text-amber-300'
                          : 'glass-control text-slate-600 dark:text-slate-300'
                      }`}>
                        PD {pd.index}
                      </span>
                      {isSelected ? (
                        <Zap className="w-3 h-3 text-amber-600 dark:text-amber-400 fill-current animate-pulse" />
                      ) : pd.isMonthActive ? (
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500" title="Active in target month" />
                      ) : null}
                    </div>

                    {/* Planet Clean Name */}
                    <span className="text-xs font-black truncate block text-slate-900 dark:text-slate-100">
                      {pd.cleanName}
                    </span>

                    {/* Date Span or In-between status */}
                    <div className="mt-1 pt-1 border-t border-slate-300/60 dark:border-slate-700/60 text-[9px] font-mono leading-tight tabular-nums">
                      {pd.startDate && pd.endDate ? (
                        <span className="text-slate-600 dark:text-slate-400 block truncate" title={`${pd.startDate} to ${pd.endDate}`}>
                          {pd.startDate.slice(5)} &rarr; {pd.endDate.slice(5)}
                        </span>
                      ) : (
                        <span className="text-slate-500 dark:text-slate-400 block truncate">Vimshottari PD</span>
                      )}

                      {pd.isMonthActive && (
                        <span className="text-amber-800 dark:text-amber-300 font-bold block truncate mt-0.5">
                          &bull; In Month
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* AD PRESSURE CHAMBER & PD DELIVERY MATRIX */}
      <ADChamberMatrixCard dynamics={adChamberDynamics} />

      {/* SECTION 2: THREE NAKSHATRA ENTRY GATES WITH ICON-BASED PERSPECTIVE SWITCHES */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="text-xs font-extrabold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 uppercase tracking-wider">
            <Layers className="w-3.5 h-3.5 text-purple-700 dark:text-purple-400" />
            <span>2. Three Nakshatra Entry Gates for {toCleanEnglishPlanet(selectedHandKey)}:</span>
          </label>
          <span className="text-[11px] text-purple-800 dark:text-purple-300">
            Switch perspectives with icons: <strong className="text-cyan-800 dark:text-cyan-300">Asc</strong> (Lagna) &bull; <strong className="text-amber-800 dark:text-amber-300">Moon</strong> (Janma) &bull; <strong className="text-purple-800 dark:text-purple-300">Both</strong> (Combined)
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {gateDetails.map((gate, idx) => {
            const currentGatePerspective = gatePerspectives[idx] || 'combined';

            return (
              <div
                key={gate.nakshatraName}
                className="glass-subpanel rounded-xl p-3.5 space-y-2.5 hover:border-purple-500/45 transition flex flex-col justify-between"
              >
                <div className="space-y-2">
                  {/* Gate Title & Rashi */}
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <span className="w-5 h-5 rounded-full bg-purple-500/20 text-purple-800 dark:text-purple-300 font-mono text-xs flex items-center justify-center font-bold tabular-nums">
                        {idx + 1}
                      </span>
                      <span className="text-sm font-extrabold text-slate-900 dark:text-white">
                        {gate.nakshatraName}
                      </span>
                    </div>
                    <span className="text-xs font-bold text-amber-800 dark:text-amber-300 bg-amber-500/15 px-2 py-0.5 rounded border border-amber-500/35">
                      {gate.rashiName.split(' ')[0]}
                    </span>
                  </div>

                  {/* Dual House Coordinates */}
                  <div className="grid grid-cols-2 gap-1.5 text-center text-xs">
                    <div className="glass-control p-1.5 rounded-lg">
                      <span className="text-[10px] text-slate-600 dark:text-slate-400 block font-semibold">From Lagna</span>
                      <span className="font-extrabold text-cyan-800 dark:text-cyan-300 tabular-nums">House {gate.houseFromLagna}</span>
                    </div>
                    <div className="glass-control p-1.5 rounded-lg">
                      <span className="text-[10px] text-slate-600 dark:text-slate-400 block font-semibold">From Janma</span>
                      <span className="font-extrabold text-amber-800 dark:text-amber-300 tabular-nums">House {gate.houseFromRashi}</span>
                    </div>
                  </div>

                  {/* Anatomy & Significations */}
                  <div className="glass-control text-[11px] text-slate-700 dark:text-slate-300 p-2 rounded-lg space-y-0.5">
                    <span className="font-bold text-purple-800 dark:text-purple-300 block text-[10.5px]">Anatomical Seat:</span>
                    <p className="text-slate-700 dark:text-slate-300 leading-tight">{gate.anatomicalSeat}</p>
                  </div>

                  {/* ALL TRANSITING GRAHAS PASSING THROUGH / CRASHED IN THIS GATE */}
                  <div className="text-[11px] pt-1 border-t border-slate-300/60 dark:border-slate-700/60 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-600 dark:text-slate-400 font-semibold text-[10.5px] tabular-nums">
                        Grahas Active in Gate ({gate.activeGrahasInGate.length}):
                      </span>
                      {gate.activeGrahasInGate.length > 0 ? (
                        <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-rose-500/15 text-rose-800 dark:text-rose-300 border border-rose-500/35">
                          Active Ingress
                        </span>
                      ) : (
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 italic">Clear Gate</span>
                      )}
                    </div>

                    {gate.activeGrahasInGate.length > 0 ? (
                      <div className="flex flex-wrap gap-1">
                        {gate.activeGrahasInGate.map(gr => (
                          <span
                            key={gr.name}
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold border flex items-center gap-1 ${
                              gr.type === 'natal'
                                ? 'glass-control text-slate-700 dark:text-slate-300'
                                : gr.isExalted
                                ? 'bg-amber-500/20 border-amber-500/50 text-amber-900 dark:text-amber-200'
                                : 'bg-rose-500/15 border-rose-500/45 text-rose-900 dark:text-rose-200'
                            }`}
                            title={`${gr.name}: ${gr.passageWindow || 'In Gate'}`}
                          >
                            <span className="text-amber-600 dark:text-amber-400 text-[8px]">{gr.isExalted ? '★' : '•'}</span>
                            <span>{gr.name}</span>
                            {gr.passageWindow && (
                              <span className="text-[8.5px] opacity-80 font-mono tabular-nums">
                                ({gr.passageWindow.replace(`${MONTH_NAMES[selectedMonth].slice(0, 3)} `, '')})
                              </span>
                            )}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[10.5px] text-slate-500 dark:text-slate-400 italic">
                        No planets currently occupying this sign
                      </p>
                    )}

                    {/* Chandra (Moon) 2.5-Day Ignition Window */}
                    <div className="flex items-center justify-between text-[10.5px] font-mono bg-indigo-500/15 dark:bg-indigo-950/60 p-2 rounded-lg border border-cyan-500/40 text-cyan-900 dark:text-cyan-200">
                      <div className="flex items-center gap-1.5">
                        <Moon className="w-3.5 h-3.5 text-cyan-700 dark:text-cyan-400 fill-current animate-pulse" />
                        <div>
                          <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1">
                            <span>Chandra Window:</span>
                            <span className="text-amber-800 dark:text-amber-300 font-extrabold tabular-nums">{gate.moonIngressWindow || '~2.5-Day Ingress'}</span>
                          </div>
                          <div className="text-[9.5px] text-slate-600 dark:text-slate-400 font-sans">
                            Ignites dormant grahas into felt manifestation
                          </div>
                        </div>
                      </div>
                      <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-500/40">
                        ⚡ Acute
                      </span>
                    </div>
                  </div>
                </div>

                {/* COMPACT SEGMENTED ICON SWITCH: [Asc] [Moon] [Asc + Moon] */}
                <div className="pt-2.5 border-t border-slate-300/60 dark:border-slate-700/60 flex items-center justify-between gap-2">
                  <span className="text-[10px] uppercase font-bold text-slate-600 dark:text-slate-400 flex items-center gap-1">
                    <span>Perspective:</span>
                  </span>

                  <div className="glass-segmented inline-flex items-center p-0.5 rounded-lg">
                    {/* Switch 1: Ascendant (Lagna) */}
                    <button
                      type="button"
                      onClick={() => handleSetGatePerspective(idx, 'lagna')}
                      className={`px-2 py-1 rounded-md text-[10px] font-bold flex items-center gap-1 transition cursor-pointer ${
                        currentGatePerspective === 'lagna'
                          ? 'bg-cyan-600 dark:bg-cyan-500 text-white dark:text-slate-950 font-black shadow'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                      title="From Lagna (Ascendant - Physical Body, Anatomy & Scars)"
                    >
                      <Compass className="w-3 h-3" />
                      <span>Asc</span>
                    </button>

                    {/* Switch 2: Janma (Moon) */}
                    <button
                      type="button"
                      onClick={() => handleSetGatePerspective(idx, 'rashi')}
                      className={`px-2 py-1 rounded-md text-[10px] font-bold flex items-center gap-1 transition cursor-pointer ${
                        currentGatePerspective === 'rashi'
                          ? 'glass-btn-primary text-slate-950 font-black'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                      title="From Janma Rashi (Moon - Psychological Weather & Fortune)"
                    >
                      <Moon className="w-3 h-3 fill-current" />
                      <span>Moon</span>
                    </button>

                    {/* Switch 3: Combined (Both Ascendant + Moon) */}
                    <button
                      type="button"
                      onClick={() => handleSetGatePerspective(idx, 'combined')}
                      className={`px-2 py-1 rounded-md text-[10px] font-bold flex items-center gap-0.5 transition cursor-pointer ${
                        currentGatePerspective === 'combined'
                          ? 'bg-purple-600 text-white font-black shadow'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                      title="Combined Dual Perspective (Ascendant + Moon)"
                    >
                      <Compass className="w-3 h-3" />
                      <span className="text-[8.5px] font-black">+</span>
                      <Moon className="w-3 h-3 fill-current" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* SECTION 3: MANUFACTURED EVENTS (DIRECT FROM LLM - NO HARDCODED PRE-POPULATION) */}
      <div className="space-y-3 pt-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <label className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5 uppercase tracking-wider">
              <Activity className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              <span>
                3. Manufactured Probable Events — {engineMode === 'classic' ? 'Classic Overlay' : 'Standard (Gochara & Gates)'} ({manufacturedEvents.length} Events):
              </span>
            </label>
            <div className="glass-segmented inline-flex items-center p-0.5 rounded-lg">
              <button
                type="button"
                onClick={() => setEngineMode('standard')}
                className={`px-2 py-0.5 rounded-md text-[10.5px] font-bold transition cursor-pointer ${
                  engineMode === 'standard'
                    ? 'bg-slate-800 dark:bg-slate-200 text-white dark:text-slate-950'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Standard View ({standardEvents.length})
              </button>
              <button
                type="button"
                onClick={() => setEngineMode('classic')}
                className={`px-2 py-0.5 rounded-md text-[10.5px] font-bold transition cursor-pointer ${
                  engineMode === 'classic'
                    ? 'bg-purple-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Classic View ({classicEvents.length})
              </button>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {lastExecutionTimeMs !== null && (
              <span className="text-[11px] text-emerald-700 dark:text-emerald-400 font-mono font-semibold tabular-nums">
                ✓ Generated in {(lastExecutionTimeMs / 1000).toFixed(1)}s via {lastSynthesizedModel}
              </span>
            )}
            <div className="flex items-center gap-1 pl-2 border-l border-slate-300/60 dark:border-slate-700/60">
              <button
                type="button"
                onClick={handleDownloadPdf}
                className="glass-control flex items-center gap-1 px-2.5 py-1 rounded-lg border-rose-500/35 text-rose-800 dark:text-rose-300 text-[11px] font-bold transition cursor-pointer active:scale-95"
                title="Download this Event Manufacturing report as PDF"
              >
                <FileText className="w-3 h-3 text-rose-600 dark:text-rose-400" />
                <span>PDF</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadHtml}
                className="glass-control flex items-center gap-1 px-2.5 py-1 rounded-lg border-amber-500/35 text-amber-800 dark:text-amber-300 text-[11px] font-bold transition cursor-pointer active:scale-95"
                title="Download this Event Manufacturing report as standalone HTML"
              >
                <FileCode className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                <span>HTML</span>
              </button>
              {activeIsUnlockedProtected && activeSavedRecord && (
                <button
                  type="button"
                  onClick={() => handleLockActiveRecord(activeSavedRecord.id, engineMode)}
                  className="glass-control flex items-center gap-1 px-2.5 py-1 rounded-lg border-emerald-500/40 text-emerald-800 dark:text-emerald-300 text-[11px] font-bold transition cursor-pointer active:scale-95"
                  title="Lock this protected interpretation immediately"
                >
                  <Lock className="w-3 h-3" />
                  <span>Lock Now</span>
                </button>
              )}
              {(manufacturedEvents.length > 0 || activeSavedRecord) && (
                (activeSavedRecord?.isProtected || (activeSavedRecord && vaultEnabled)) ? (
                  <button
                    type="button"
                    onClick={() => openAuthModalForRecord('delete', activeSavedRecord)}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/12 hover:bg-rose-500/22 border border-rose-500/35 text-rose-700 dark:text-rose-300 text-[11px] font-bold transition cursor-pointer active:scale-95"
                    title="Delete saved interpretation (requires Authenticator app verification)"
                  >
                    <Lock className="w-3 h-3" />
                    <Trash2 className="w-3 h-3" />
                    <span>Delete</span>
                  </button>
                ) : confirmClearEvents ? (
                  <div className="flex items-center gap-1 ml-1">
                    <button
                      type="button"
                      onClick={handleClearManufacturedEvents}
                      className="flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold cursor-pointer transition"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Confirm Delete</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearEvents(false)}
                      className="glass-control px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer transition"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClearEvents(true)}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/12 hover:bg-rose-500/22 border border-rose-500/35 text-rose-700 dark:text-rose-300 text-[11px] font-bold transition cursor-pointer active:scale-95"
                    title="Delete generated Event Manufacturing events so you can regenerate"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Delete</span>
                  </button>
                )
              )}
            </div>
          </div>
        </div>

        {/* LOADING STATE */}
        {isSynthesizing && (
          <div className="glass-subpanel border-2 border-dashed border-purple-500/50 rounded-xl p-8 text-center space-y-3">
            <RefreshCw className="w-8 h-8 text-purple-600 dark:text-purple-400 animate-spin mx-auto" />
            <div className="space-y-1">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                Contacting {activeProviderName} ({synthesisSeconds}s)...
              </h4>
              <p className="text-xs text-slate-600 dark:text-slate-400 max-w-md mx-auto">
                Synthesizing entry gate passages, Lagna somatic seats, and Rashi fortune conditions for Delivering Hand: <strong className="text-purple-800 dark:text-purple-300">{toCleanEnglishPlanet(selectedHandKey)}</strong> with customized icon perspectives.
              </p>
            </div>
            <button
              type="button"
              onClick={handleCancelSynthesis}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/50 text-rose-800 dark:text-rose-200 font-bold text-xs transition cursor-pointer"
            >
              <XCircle className="w-3.5 h-3.5" />
              <span>Cancel Request</span>
            </button>
          </div>
        )}

        {/* LOCKED & AUTHENTICATOR-PROTECTED STATE */}
        {!isSynthesizing && activeIsLocked && activeSavedRecord && (
          <div className="glass-subpanel border-2 border-emerald-500/40 rounded-xl p-8 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 flex items-center justify-center mx-auto">
              <Lock className="w-6 h-6" />
            </div>
            <div className="space-y-1.5 max-w-lg mx-auto">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                {activeSavedRecord.monthLabel} — {activeSavedRecord.mode === 'classic' ? 'Classic Overlay' : 'Standard'} Interpretation is Locked
              </h4>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Stored securely with AES-256-GCM encryption for <strong>{personId}</strong> ({activeSavedRecord.eventCount} events
                {activeSavedRecord.inferredCount > 0 ? ` + ${activeSavedRecord.inferredCount} inferred` : ''}
                {activeSavedRecord.model ? ` · ${activeSavedRecord.model}` : ''}). Enter your Authenticator code to unlock or delete.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => openAuthModalForRecord('unlock', activeSavedRecord)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs transition shadow-lg shadow-emerald-600/25 cursor-pointer active:scale-95"
              >
                <Unlock className="w-4 h-4" />
                <span>Unlock with Authenticator</span>
              </button>
              <button
                type="button"
                onClick={() => openAuthModalForRecord('delete', activeSavedRecord)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-700 dark:text-rose-300 font-bold text-xs transition cursor-pointer active:scale-95"
              >
                <Trash2 className="w-4 h-4" />
                <span>Delete (Auth Required)</span>
              </button>
            </div>
          </div>
        )}

        {/* EMPTY STATE: INVITING ACTION TO MANUFACTURE IN LLM */}
        {!isSynthesizing && !activeIsLocked && manufacturedEvents.length === 0 && (
          <div className="glass-subpanel rounded-xl p-8 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-purple-500/15 border border-purple-500/35 text-purple-700 dark:text-purple-400 flex items-center justify-center mx-auto">
              <Sparkles className="w-6 h-6 animate-pulse" />
            </div>
            <div className="space-y-1 max-w-lg mx-auto">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                Ready to Manufacture {engineMode === 'classic' ? 'Classic Overlay' : 'Standard'} Events for {toCleanEnglishPlanet(selectedHandKey)}
              </h4>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {engineMode === 'classic'
                  ? `Overlays Layer 1 Natal Promise + Layer 2 Dasha-Bhukti-PD + Layer 3 Gochara & 3 Nakshatra Gates, and lets you add your 3 scenarios for a full interpretative narrative and inferred events in ${activeProviderName}.`
                  : `Uses Gochara transits, the AD Pressure Chamber, and the 3 Nakshatra Delivery Gates (no Natal Promise overlay or scenarios) in ${activeProviderName}.`}
              </p>
            </div>
            <button
              type="button"
              onClick={handleTriggerManufacture}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-extrabold text-xs transition shadow-lg shadow-purple-600/30 cursor-pointer active:scale-95"
            >
              <Zap className="w-4 h-4 fill-current text-amber-300" />
              <span>{engineMode === 'classic' ? 'Manufacture Classic Events + Scenarios' : 'Manufacture Standard Events in LLM'}</span>
            </button>
          </div>
        )}

        {/* LIST OF EVENTS GENERATED BY LLM */}
        {!isSynthesizing && manufacturedEvents.length > 0 && (
          <div className="space-y-3">
            <div className="glass-subpanel p-3 rounded-xl border-purple-500/40 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <span className="text-xs font-black uppercase text-purple-800 dark:text-purple-200 tracking-wider tabular-nums">
                  Showing All {manufacturedEvents.length} Possible Events
                </span>
                <span className="text-[11px] font-mono text-amber-800 dark:text-amber-300 font-bold bg-amber-500/15 border border-amber-500/35 px-2 py-0.5 rounded-full">
                  Ranked by Highest Likelihood
                </span>
              </div>
              <div className="flex items-center gap-2 text-[10px] font-mono tabular-nums">
                <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border border-emerald-500/40 font-bold">
                  {manufacturedEvents.filter(e => e.isHighProbability).length} High Likelihood (Acute)
                </span>
                <span className="glass-control px-2 py-0.5 rounded text-slate-700 dark:text-slate-300">
                  {manufacturedEvents.filter(e => !e.isHighProbability).length} Latent / Dormant
                </span>
              </div>
            </div>

            {manufacturedEvents.map((event, idx) => (
              <div
                key={event.id}
                className={`p-4 rounded-xl border transition space-y-2.5 ${
                  event.isHighProbability
                    ? 'glass-panel border-purple-500/50'
                    : 'glass-subpanel'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-slate-600 dark:text-slate-400 tabular-nums">
                      Event {idx + 1}.
                    </span>
                    <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                      {event.title}
                    </h4>
                  </div>

                  <div className="flex items-center gap-2">
                    {/* Optional Portfolio Tag */}
                    {event.portfolio && (
                      <span className="glass-control text-[10px] font-bold px-2 py-0.5 rounded text-slate-700 dark:text-slate-300">
                        {event.portfolio}
                      </span>
                    )}

                    {/* Probability Score Badge */}
                    <span className={`text-xs font-black px-2.5 py-0.5 rounded-lg border font-mono flex items-center gap-1 tabular-nums ${
                      event.probabilityScore >= 70
                        ? 'bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border-emerald-500/40'
                        : event.probabilityScore >= 50
                        ? 'bg-amber-500/20 text-amber-800 dark:text-amber-300 border-amber-500/40'
                        : 'glass-control text-slate-700 dark:text-slate-300'
                    }`}>
                      <TrendingUp className="w-3 h-3" />
                      <span>{event.probabilityScore}% Probable</span>
                    </span>
                  </div>
                </div>

                {/* MOON TRIGGER & LATENCY STATUS BADGE */}
                {(event.hasMoonSupport || event.latencyStatus === 'acute_moon_triggered') ? (
                  <div className="flex flex-wrap items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-900 dark:text-amber-200 text-xs font-semibold">
                    <Zap className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 fill-current animate-pulse" />
                    <span><strong>⚡ Chandra (Moon) Ignition Active</strong> {event.moonWindowDates ? `(${event.moonWindowDates})` : ''} &bull; Tangible Manifestation</span>
                    <span className="text-[10px] text-slate-700 dark:text-slate-300 font-normal hidden sm:inline">— Moon transit or 7th aspect overlaps active window</span>
                  </div>
                ) : (
                  <div className="glass-control flex flex-wrap items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-slate-600 dark:text-slate-300 text-xs tabular-nums">
                    <Clock className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                    <span><strong>💤 Active Background Effort — No Moon Transit or 7th Aspect in Window</strong> ({event.probabilityScore}%) &bull; Less Felt</span>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 hidden sm:inline">— Effort builds silently without an in-window Moon transit or aspect</span>
                  </div>
                )}

                {/* FULL UN-TRUNCATED MANIFESTATION DESCRIPTION */}
                <p className="glass-control text-xs sm:text-[13px] text-slate-800 dark:text-slate-200 leading-relaxed font-medium p-3.5 rounded-lg whitespace-pre-wrap break-words">
                  {event.narrative}
                </p>

                {/* Astrological Gate Trigger */}
                {event.gateTrigger && (
                  <div className="text-[11px] text-slate-600 dark:text-slate-400 pt-0.5 whitespace-pre-wrap break-words">
                    <strong className="text-purple-800 dark:text-purple-300">Trigger Mechanism: </strong>
                    <span>{event.gateTrigger}</span>
                  </div>
                )}

                {/* Per-Event Clarification Thread (locked to Gemini or Fable) */}
                <EventClarificationThread
                  event={event}
                  eventKind="manifested"
                  context={clarificationContext}
                  parentModelLabel={lastSynthesizedModel}
                  fallbackProvider={selectedProvider}
                  onThreadUpdated={(evId, provider, nextThread) =>
                    handleEventThreadUpdated('manifested', evId, provider, nextThread)
                  }
                />
              </div>
            ))}
          </div>
        )}

        {/* CLASSIC-ONLY: FULL INTERPRETATIVE NARRATIVE BUILT FROM USER'S 3 SCENARIOS / QUESTIONS */}
        {!isSynthesizing && engineMode === 'classic' && activeScenarioNarrative && (
          <div className="space-y-3 pt-4 mt-4 border-t border-purple-500/35">
            <div className="glass-subpanel p-3.5 rounded-xl border-amber-500/40 flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  <span className="text-xs sm:text-sm font-black uppercase text-slate-900 dark:text-white tracking-wider">
                    Classic Interpretative Narrative (Built From Your Scenarios)
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  Full, un-truncated synthesis overlaying your scenarios onto Natal Promise, Dasha-Bhukti-PD, and {MONTH_NAMES[selectedMonth]} {selectedYear} transits.
                </p>
              </div>
            </div>
            <div className="glass-panel border-purple-500/45 rounded-xl p-4 sm:p-5 text-xs sm:text-sm text-slate-800 dark:text-slate-100 leading-relaxed whitespace-pre-wrap break-words space-y-2">
              {activeScenarioNarrative}
            </div>
          </div>
        )}

        {/* CLASSIC-ONLY: INFERRED EVENTS FOR YOU (MATCHED TO USER'S PROVIDED SCENARIOS - RENDERED BELOW GENERAL EVENTS) */}
        {!isSynthesizing && engineMode === 'classic' && (inferredEvents.length > 0 || (manufacturedEvents.length > 0 && submittedScenarios.length > 0)) && (
          <div className="space-y-3 pt-4 mt-4 border-t border-purple-500/30">
            <div className="glass-subpanel p-3.5 rounded-xl border-purple-500/45 flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-purple-700 dark:text-purple-300" />
                  <span className="text-xs sm:text-sm font-black uppercase text-purple-900 dark:text-purple-200 tracking-wider tabular-nums">
                    Inferred Events For You ({inferredEvents.length} Context-Matched)
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  Specific deductions connecting your current real-life scenarios with this month&apos;s Nakshatra Gates, Special Yogas, and Chandra Moon windows.
                </p>
              </div>
              <button
                type="button"
                onClick={openScenarioModal}
                className="glass-control px-3 py-1.5 rounded-lg text-[11px] font-bold text-purple-800 dark:text-purple-200 border-purple-500/35 hover:border-purple-400 transition cursor-pointer"
              >
                Update Scenarios &amp; Re-Run
              </button>
            </div>

            {submittedScenarios.length > 0 && (
              <div className="glass-control rounded-xl p-3 border-purple-500/30 space-y-1.5">
                <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-purple-800 dark:text-purple-300">
                  Your Provided Scenarios (Treated as Given Context)
                </div>
                <ul className="space-y-1 text-xs text-slate-800 dark:text-slate-200">
                  {submittedScenarios.map((sc, sIdx) => (
                    <li key={sIdx} className="leading-snug font-medium">
                      {sc}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {inferredEvents.length > 0 ? (
              inferredEvents.map((event, idx) => (
                <div
                  key={event.id}
                  className="glass-panel border-purple-500/55 p-4 rounded-xl transition space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-extrabold text-purple-700 dark:text-purple-300 tabular-nums">
                        Inferred {idx + 1}.
                      </span>
                      <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                        {event.title}
                      </h4>
                    </div>

                    <div className="flex items-center gap-2">
                      {event.portfolio && (
                        <span className="glass-control text-[10px] font-bold px-2 py-0.5 rounded text-slate-700 dark:text-slate-300">
                          {event.portfolio}
                        </span>
                      )}

                      <span className={`text-xs font-black px-2.5 py-0.5 rounded-lg border font-mono flex items-center gap-1 tabular-nums ${
                        event.probabilityScore >= 70
                          ? 'bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border-emerald-500/40'
                          : event.probabilityScore >= 50
                          ? 'bg-amber-500/20 text-amber-800 dark:text-amber-300 border-amber-500/40'
                          : 'glass-control text-slate-700 dark:text-slate-300'
                      }`}>
                        <TrendingUp className="w-3 h-3" />
                        <span>{event.probabilityScore}% Probable</span>
                      </span>
                    </div>
                  </div>

                  {event.matchedScenario && (
                    <div className="inline-flex flex-wrap items-center gap-1.5 px-2.5 py-1 rounded-lg bg-purple-500/15 border border-purple-500/35 text-purple-900 dark:text-purple-200 text-[11px] font-bold">
                      <span>Matched Scenario:</span>
                      <span className="font-semibold text-slate-800 dark:text-slate-100">{event.matchedScenario}</span>
                    </div>
                  )}

                  {(event.hasMoonSupport || event.latencyStatus === 'acute_moon_triggered') ? (
                    <div className="flex flex-wrap items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-900 dark:text-amber-200 text-xs font-semibold">
                      <Zap className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 fill-current animate-pulse" />
                      <span><strong>⚡ Chandra (Moon) Ignition Active</strong> {event.moonWindowDates ? `(${event.moonWindowDates})` : ''} &bull; Tangible Manifestation</span>
                    </div>
                  ) : (
                    <div className="glass-control flex flex-wrap items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-slate-600 dark:text-slate-300 text-xs tabular-nums">
                      <Clock className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                      <span><strong>💤 Active Background Effort — No Moon Transit or 7th Aspect in Window</strong> ({event.probabilityScore}%)</span>
                    </div>
                  )}

                  <p className="glass-control text-xs sm:text-[13px] text-slate-800 dark:text-slate-200 leading-relaxed font-medium p-3.5 rounded-lg whitespace-pre-wrap break-words">
                    {event.narrative}
                  </p>

                  {event.gateTrigger && (
                    <div className="text-[11px] text-slate-600 dark:text-slate-400 pt-0.5 whitespace-pre-wrap break-words">
                      <strong className="text-purple-800 dark:text-purple-300">Trigger Mechanism: </strong>
                      <span>{event.gateTrigger}</span>
                    </div>
                  )}

                  {/* Per-Event Clarification Thread (locked to Gemini or Fable) */}
                  <EventClarificationThread
                    event={event}
                    eventKind="inferred"
                    context={clarificationContext}
                    parentModelLabel={lastSynthesizedModel}
                    fallbackProvider={selectedProvider}
                    onThreadUpdated={(evId, provider, nextThread) =>
                      handleEventThreadUpdated('inferred', evId, provider, nextThread)
                    }
                  />
                </div>
              ))
            ) : (
              <div className="glass-subpanel rounded-xl p-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-300">
                <span>The selected model did not return separate inferred events for these scenarios. Try re-running or switching to Gemini / Claude.</span>
                <button
                  type="button"
                  onClick={() => handleSynthesizeEvents(submittedScenarios, 'classic')}
                  className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs transition cursor-pointer"
                >
                  Re-Run Inference
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* MODAL: RAW PROMPT INSPECTOR (EYE ICON) */}
      {showPromptModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/75 dark:bg-slate-950/85 backdrop-blur-md animate-fadeIn">
          <div className="glass-panel rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            <div className="glass-header-slab p-4 sm:p-5 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="glass-control p-2 rounded-xl border-purple-500/35 text-purple-700 dark:text-purple-400">
                  <Eye className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                    <span>Event Manufacturing Engine Prompt Payload ({engineMode === 'classic' ? 'Classic Overlay' : 'Standard'})</span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-purple-500/15 text-purple-800 dark:text-purple-300 border border-purple-500/35">
                      {LLM_PROVIDERS[selectedProvider]?.name || activeProviderName}
                    </span>
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {engineMode === 'classic'
                      ? 'Exact Classic 3-layer payload: Natal Promise (D1/D9/Yogas/SAV) + Dasha-Bhukti-PD Promise & Sambandha + Gochara transits, 3 Nakshatra gates & your scenarios.'
                      : 'Exact Standard payload: Gochara transits, AD Pressure Chamber, 3 Nakshatra gates, and per-gate icon switches (no Natal Promise overlay or scenarios).'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyPrompt}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs transition cursor-pointer shadow active:scale-95"
                  title="Copy complete raw prompt to clipboard"
                >
                  {promptCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{promptCopied ? 'Copied!' : 'Copy Prompt'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowPromptModal(false)}
                  className="glass-control p-1.5 rounded-xl text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition cursor-pointer"
                >
                  &times;
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto p-4 bg-slate-900/95 dark:bg-black/75 font-mono text-xs text-slate-100 dark:text-slate-200 select-text">
              <pre className="whitespace-pre-wrap leading-relaxed">{promptPayload}</pre>
            </div>

            <div className="glass-subpanel p-3 border-x-0 border-b-0 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
              <span className="flex items-center gap-1.5 text-purple-800 dark:text-purple-300">
                <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                <span>Strict Parashara &amp; Nadi Gate Formulation</span>
              </span>
              <button
                type="button"
                onClick={() => setShowPromptModal(false)}
                className="glass-control px-4 py-1.5 rounded-xl text-slate-800 dark:text-slate-200 text-xs font-semibold cursor-pointer"
              >
                Close Inspector
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CURRENT REAL-LIFE SCENARIOS INPUT POPUP */}
      {showScenarioModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/75 dark:bg-slate-950/85 backdrop-blur-md animate-fadeIn">
          <div className="glass-panel rounded-2xl max-w-xl w-full max-h-[90vh] flex flex-col overflow-hidden border-purple-500/45">
            <div className="glass-header-slab p-4 sm:p-5 flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <div className="glass-control p-2 rounded-xl border-purple-500/40 text-purple-700 dark:text-purple-300 shrink-0">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                    Classic Mode — Add Your Scenarios / Questions (Optional)
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
                    Classic Overlay applies <strong>Natal Promise + Dasha Bhukti + Gochara transits</strong>. Share up to 3 (or more) scenarios/questions below as context (1, 2, 3 or A, B, C). Classic will generate all detailed general events, a <strong className="text-amber-700 dark:text-amber-300">full interpretative narrative</strong> built around your scenarios, and <strong className="text-purple-800 dark:text-purple-300">Inferred Events For You</strong>.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowScenarioModal(false)}
                className="glass-control p-1.5 rounded-xl text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition cursor-pointer shrink-0"
                title="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-auto p-4 sm:p-5 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                    Label Format:
                  </span>
                  <div className="glass-segmented inline-flex items-center p-0.5 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setScenarioStyle('numbers')}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition cursor-pointer ${
                        scenarioStyle === 'numbers'
                          ? 'bg-purple-600 text-white shadow'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      1, 2, 3
                    </button>
                    <button
                      type="button"
                      onClick={() => setScenarioStyle('letters')}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition cursor-pointer ${
                        scenarioStyle === 'letters'
                          ? 'bg-purple-600 text-white shadow'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      A, B, C
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {scenarioDrafts.some(d => d.trim().length > 0) && (
                    <button
                      type="button"
                      onClick={() => setScenarioDrafts(['', '', ''])}
                      className="text-[11px] font-semibold text-rose-700 dark:text-rose-300 hover:underline cursor-pointer"
                    >
                      Clear All
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setScenarioDrafts(prev => [...prev, ''])}
                    className="glass-control inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold text-purple-800 dark:text-purple-300 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add Scenario</span>
                  </button>
                </div>
              </div>

              <div className="space-y-2.5">
                {scenarioDrafts.map((val, idx) => {
                  const marker = getScenarioMarker(idx, scenarioStyle);
                  const placeholder =
                    idx === 0
                      ? 'e.g., Going through a monthly revenue cut'
                      : idx === 1
                      ? 'e.g., Expecting an interview call from my employer with background details'
                      : 'e.g., Any other current situation or context you are navigating...';
                  return (
                    <div key={idx} className="flex items-start gap-2">
                      <span className="glass-control mt-1.5 min-w-[2rem] h-7 flex items-center justify-center rounded-lg text-xs font-black text-purple-800 dark:text-purple-300 font-mono shrink-0">
                        {marker}
                      </span>
                      <textarea
                        rows={2}
                        value={val}
                        onChange={(e) => {
                          const nextVal = e.target.value;
                          setScenarioDrafts(prev => prev.map((item, i) => (i === idx ? nextVal : item)));
                        }}
                        placeholder={placeholder}
                        className="glass-control flex-1 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-purple-400 resize-y"
                      />
                      {scenarioDrafts.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setScenarioDrafts(prev => prev.filter((_, i) => i !== idx))}
                          className="glass-control mt-1.5 p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition cursor-pointer shrink-0"
                          title="Remove scenario"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="glass-subpanel p-3.5 sm:p-4 border-x-0 border-b-0 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setClassicScenarios([]);
                  setClassicNarrative('');
                  setClassicInferredEvents([]);
                  setShowScenarioModal(false);
                  handleSynthesizeEvents([], 'classic');
                }}
                className="glass-control px-3.5 py-2 rounded-xl text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer hover:border-slate-400 transition"
              >
                Skip Scenarios (Classic Events Only)
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowScenarioModal(false)}
                  className="glass-control px-3 py-2 rounded-xl text-slate-600 dark:text-slate-300 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const formatted = formatScenariosList(scenarioDrafts, scenarioStyle);
                    setClassicScenarios(formatted);
                    setShowScenarioModal(false);
                    handleSynthesizeEvents(formatted, 'classic');
                  }}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 via-indigo-600 to-amber-500 hover:from-purple-500 hover:to-amber-400 text-white font-extrabold text-xs transition shadow-lg shadow-purple-600/30 cursor-pointer active:scale-95"
                >
                  <Zap className="w-3.5 h-3.5 fill-current text-amber-200" />
                  <span>
                    {formatScenariosList(scenarioDrafts, scenarioStyle).length > 0
                      ? `Generate Classic + Narrative (${formatScenariosList(scenarioDrafts, scenarioStyle).length} Scenarios)`
                      : 'Generate Classic Events'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* AUTHENTICATOR UNLOCK / DELETE MODAL */}
      {authModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => !isAuthSubmitting && setAuthModal(null)}
        >
          <div
            className="glass-panel rounded-2xl w-full max-w-md overflow-hidden shadow-2xl border border-slate-300/60 dark:border-slate-700/80"
            onClick={e => e.stopPropagation()}
          >
            <div className={`p-4 border-b flex items-center justify-between ${
              authModal.mode === 'delete'
                ? 'bg-rose-500/10 border-rose-500/30'
                : 'bg-emerald-500/10 border-emerald-500/30'
            }`}>
              <div className="flex items-center gap-2.5">
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center border ${
                  authModal.mode === 'delete'
                    ? 'bg-rose-500/15 border-rose-500/40 text-rose-700 dark:text-rose-300'
                    : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                }`}>
                  {authModal.mode === 'delete' ? <Trash2 className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                </div>
                <div>
                  <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    {authModal.mode === 'delete' ? 'Confirm Protected Delete' : 'Unlock Protected Interpretation'}
                  </h4>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">
                    {authModal.record.monthLabel} · {authModal.record.mode === 'classic' ? 'Classic' : 'Standard'} · {personId}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !isAuthSubmitting && setAuthModal(null)}
                className="p-1.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800/70 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitAuthModal} className="p-5 space-y-4">
              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                {authModal.mode === 'delete'
                  ? 'Deleting this saved monthly interpretation permanently removes it from this profile. Verify with your Authenticator app to continue.'
                  : 'This monthly interpretation is encrypted for this profile. Enter your 6-digit code from your Authenticator app to decrypt and view it.'}
              </p>

              <div className="space-y-2">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 block">
                  {authMethod === 'totp' ? '6-Digit Authenticator Code' : 'Recovery Passphrase'}
                </label>
                {authMethod === 'totp' ? (
                  <input
                    type="text"
                    inputMode="numeric"
                    autoFocus
                    maxLength={6}
                    value={authCredential}
                    onChange={e => setAuthCredential(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="000000"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-300 dark:border-slate-700 text-center font-mono text-lg font-extrabold tracking-[0.4em] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                  />
                ) : (
                  <input
                    type="password"
                    autoFocus
                    value={authCredential}
                    onChange={e => setAuthCredential(e.target.value)}
                    placeholder="Enter recovery passphrase..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                  />
                )}
                <button
                  type="button"
                  onClick={() => {
                    setAuthMethod(m => (m === 'totp' ? 'passphrase' : 'totp'));
                    setAuthCredential('');
                    setAuthError(null);
                  }}
                  className="text-[11px] font-semibold text-purple-700 dark:text-purple-300 hover:underline cursor-pointer"
                >
                  {authMethod === 'totp' ? 'Use recovery passphrase instead' : 'Use 6-digit Authenticator code instead'}
                </button>
              </div>

              {authError && (
                <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-xs text-rose-800 dark:text-rose-200 font-medium">
                  {authError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => !isAuthSubmitting && setAuthModal(null)}
                  className="glass-control px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    isAuthSubmitting ||
                    (authMethod === 'totp' ? authCredential.length !== 6 : !authCredential.trim())
                  }
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold text-white transition cursor-pointer disabled:opacity-50 ${
                    authModal.mode === 'delete'
                      ? 'bg-rose-600 hover:bg-rose-500'
                      : 'bg-emerald-600 hover:bg-emerald-500'
                  }`}
                >
                  {isAuthSubmitting ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : authModal.mode === 'delete' ? (
                    <Trash2 className="w-3.5 h-3.5" />
                  ) : (
                    <Unlock className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {isAuthSubmitting
                      ? 'Verifying...'
                      : authModal.mode === 'delete'
                      ? 'Verify & Delete'
                      : 'Verify & Unlock'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* READ-ONLY PREVIEW MODAL FOR UNLOCKED SAVED INTERPRETATION FROM ANOTHER MONTH */}
      {previewUnlockedRecord && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPreviewUnlockedRecord(null)}
        >
          <div
            className="glass-panel rounded-2xl w-full max-w-3xl max-h-[85vh] flex flex-col overflow-hidden shadow-2xl border border-slate-300/60 dark:border-slate-700/80"
            onClick={e => e.stopPropagation()}
          >
            <div className="p-4 border-b border-slate-300/60 dark:border-slate-700/60 flex items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <Unlock className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>
                    {previewUnlockedRecord.monthLabel} — {previewUnlockedRecord.mode === 'classic' ? 'Classic Overlay' : 'Standard'}
                  </span>
                </h4>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  {previewUnlockedRecord.dashaLabel || personId}
                  {previewUnlockedRecord.model ? ` · ${previewUnlockedRecord.model}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleRequestDeleteRecord(previewUnlockedRecord)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-700 dark:text-rose-300 text-xs font-bold cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewUnlockedRecord(null)}
                  className="p-1.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800/70 text-slate-500 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              {previewUnlockedRecord.scenarioNarrative && (
                <div className="glass-subpanel rounded-xl p-3.5 border border-purple-500/35 space-y-1.5">
                  <h5 className="font-extrabold uppercase tracking-wider text-purple-800 dark:text-purple-300 text-[11px]">
                    Classic Interpretative Narrative
                  </h5>
                  <p className="text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words leading-relaxed">
                    {previewUnlockedRecord.scenarioNarrative}
                  </p>
                </div>
              )}
              <div className="space-y-2.5">
                {(previewUnlockedRecord.events || []).map((ev, i) => (
                  <div key={ev.id || i} className="glass-subpanel rounded-xl p-3 space-y-1">
                    <div className="font-bold text-slate-900 dark:text-white">
                      {i + 1}. {ev.title}
                    </div>
                    <p className="text-slate-700 dark:text-slate-300 whitespace-pre-wrap break-words leading-relaxed">
                      {ev.narrative}
                    </p>
                  </div>
                ))}
              </div>
              {Array.isArray(previewUnlockedRecord.inferredEvents) && previewUnlockedRecord.inferredEvents.length > 0 && (
                <div className="space-y-2.5 pt-2 border-t border-slate-300/60 dark:border-slate-700/60">
                  <h5 className="font-extrabold uppercase tracking-wider text-amber-800 dark:text-amber-300 text-[11px]">
                    Inferred Events For You ({previewUnlockedRecord.inferredEvents.length})
                  </h5>
                  {previewUnlockedRecord.inferredEvents.map((ev, i) => (
                    <div key={ev.id || i} className="glass-subpanel rounded-xl p-3 border border-amber-500/35 space-y-1">
                      <div className="font-bold text-slate-900 dark:text-white">{ev.title}</div>
                      <p className="text-slate-700 dark:text-slate-300 whitespace-pre-wrap break-words leading-relaxed">
                        {ev.narrative}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default EventManufacturingEngine;
