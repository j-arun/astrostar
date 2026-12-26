import React, { useState, useMemo, useEffect } from 'react';
import {
  Compass,
  Calendar,
  CalendarDays,
  Sparkles,
  Info,
  Server,
  Table,
  User,
  Database,
  ChevronDown,
  ChevronUp,
  Layers,
  FileText,
  Menu,
  X,
  GripVertical,
  RotateCcw,
  Settings,
  Crosshair,
  // === [ADDON: NATAL_V1_START] ===
  Tag,
  Check,
  Edit3,
  // === [ADDON: NATAL_V1_END] ===
  Download,
  Sun,
  Moon,
  Heart,
  Briefcase,
  Landmark,
  HelpCircle,
  Orbit
} from 'lucide-react';
import {
  samplePersonMaster,
  sampleNatalPlacements,
} from './data/horoscopeData';
import {
  executeHoroscopeTimelineQuery,
  getCurrentMonthDateRange,
  HoroscopeApiResponse,
  getRegisteredPersonList,
  syncPersonsFromBackend,
  fetchPersonDetailsFromBackend,
  ingestedPersonsRegistry
} from './data/apiService';
import storedPersonsData from './data/stored_persons.json';
import RestApiStudio, { getStarLordShort } from './components/RestApiStudio';
import { MonthlyTransitView } from './components/MonthlyTransitView';
import { PredictionStudio } from './components/PredictionStudio';
import SettingsStudio from './components/SettingsStudio';
import { VedicHouseContext, LLMProviderId } from './services/llm/types';
// === [ADDON: NATAL_V1_START] ===
import NatalV1Studio from './components/NatalV1Studio';
import {
  fetchSymbolicLabels,
  getCachedSymbolicLabels,
  saveSymbolicLabel
} from './natal_v1/symbolicLabelsClient';
import {
  consumeSectionRunGate,
  fetchSectionRunGateSnapshot,
  getReportLockForPerson,
  getRunGateForPerson,
  RUN_GATE_LOCKS_UPDATED_EVENT,
  RUN_GATES_UPDATED_EVENT,
  type SectionReportLockState,
  type SectionRunGateState
} from './natal_v1/sectionRunGatesClient';
// === [ADDON: NATAL_V1_END] ===
import { downloadChartReportPdf } from './services/chartPdfExport';
import { ChartLifeHistorySection } from './components/ChartLifeHistorySection';
import {
  deleteProfileLifeHistory,
  LifeHistoryReportsByProvider,
  loadCachedLifeHistoriesMap,
  loadProfileLifeHistories,
  saveProfileLifeHistory,
  saveProfileLifeHistoryFollowUp
} from './services/lifeHistoryService';
import { ChartRomanceCompatibilitySection } from './components/ChartRomanceCompatibilitySection';
import {
  deleteProfileRomanceReport,
  loadCachedRomanceReportsMap,
  loadProfileRomanceReports,
  RomanceReportsByProvider,
  saveProfileRomanceFollowUp,
  saveProfileRomanceReport
} from './services/romanceCompatibilityService';
import { ChartCareerIntelligenceSection } from './components/ChartCareerIntelligenceSection';
import {
  CareerReportsByProvider,
  deleteProfileCareerReport,
  loadCachedCareerReportsMap,
  loadProfileCareerReports,
  saveProfileCareerFollowUp,
  saveProfileCareerReport
} from './services/careerIntelligenceService';
import { ChartAssetCapabilitySection } from './components/ChartAssetCapabilitySection';
import {
  AssetReportsBySlot,
  deleteProfileAssetReport,
  loadCachedAssetReportsMap,
  loadProfileAssetReports,
  saveProfileAssetFollowUp,
  saveProfileAssetReport
} from './services/assetCapabilityService';
import { GeneralQuestionPage } from './components/GeneralQuestionPage';
import { AskTransitInitialSelection, AskTransitPage } from './components/AskTransitPage';
import { PdOverlayInitialSelection, PdOverlayPage } from './components/PdOverlayPage';
import { V2ChartExperience } from './v2/V2ChartExperience';
import { V2MonthlyTransitView } from './v2/V2MonthlyTransitView';
import { V2DasaBhuktiPredictionsView } from './v2/V2DasaBhuktiPredictionsView';
import {
  deleteAllProfileGeneralQuestions,
  deleteProfileGeneralQuestion,
  loadCachedGeneralQuestionsMap,
  loadProfileGeneralQuestions,
  SavedGeneralQuestionItem
} from './services/generalQuestionMeshService';
import { NatalDashaAiSynthesisResult } from './services/natalDashaPromptBuilder';

// Standard 12 South Indian chart cell coordinate mappings (row, col)
// 0,0: Meenam (Pisces)   | 0,1: Mesham (Aries)   | 0,2: Rishabam (Taurus) | 0,3: Mithunam (Gemini)
// 1,0: Kumbam (Aquarius) | Center 1,1            | Center 1,2             | 1,3: Katakam (Cancer)
// 2,0: Makaram (Capri)   | Center 2,1            | Center 2,2             | 2,3: Simham (Leo)
// 3,0: Dhanus (Sagit)    | 3,1: Vrischigam (Sco) | 3,2: Thulaam (Libra)   | 3,3: Kanni (Virgo)

interface ChartCellDef {
  r: number;
  c: number;
  signIndex: number; // 1 to 12 (1=Aries ... 12=Pisces)
  tamilName: string;
  engSign: string;
}

const SOUTH_INDIAN_CELLS: ChartCellDef[] = [
  { r: 0, c: 0, signIndex: 12, tamilName: 'மீனம்', engSign: 'Meenam (Pisces)' },
  { r: 0, c: 1, signIndex: 1, tamilName: 'மேஷம்', engSign: 'Mesham (Aries)' },
  { r: 0, c: 2, signIndex: 2, tamilName: 'ரிஷபம்', engSign: 'Rishabam (Taurus)' },
  { r: 0, c: 3, signIndex: 3, tamilName: 'மிதுனம்', engSign: 'Mithunam (Gemini)' },

  { r: 1, c: 0, signIndex: 11, tamilName: 'கும்பம்', engSign: 'Kumbam (Aquarius)' },
  { r: 1, c: 3, signIndex: 4, tamilName: 'கடகம்', engSign: 'Katakam (Cancer)' },

  { r: 2, c: 0, signIndex: 10, tamilName: 'மகரம்', engSign: 'Makaram (Capricorn)' },
  { r: 2, c: 3, signIndex: 5, tamilName: 'சிம்மம்', engSign: 'Simham (Leo)' },

  { r: 3, c: 0, signIndex: 9, tamilName: 'தனுசு', engSign: 'Dhanus (Sagittarius)' },
  { r: 3, c: 1, signIndex: 8, tamilName: 'விருச்சிகம்', engSign: 'Vrischigam (Scorpio)' },
  { r: 3, c: 2, signIndex: 7, tamilName: 'துலாம்', engSign: 'Thulaam (Libra)' },
  { r: 3, c: 3, signIndex: 6, tamilName: 'கன்னி', engSign: 'Kanni (Virgo)' },
];

export default function App() {
  // === [ADDON: NATAL_V1_START] (Added 'natal_v1' to activeTab union) ===
  const [activeTab, setActiveTab] = useState<'charts' | 'monthly' | 'overlay' | 'ask_transit' | 'natal_v1' | 'general_question' | 'report' | 'api' | 'settings'>(() => {
    try {
      const saved = typeof window !== 'undefined' ? sessionStorage.getItem('astro_active_tab_v1') : null;
      if (saved === 'natal_dasha') return 'overlay';
      if (saved === 'charts' || saved === 'monthly' || saved === 'overlay' || saved === 'ask_transit' || saved === 'natal_v1' || saved === 'general_question' || saved === 'report' || saved === 'api' || saved === 'settings') {
        return saved;
      }
    } catch {}
    return 'charts';
  });
  const [askTransitInitialSelection, setAskTransitInitialSelection] = useState<AskTransitInitialSelection | null>(null);
  const [overlayInitialSelection, setOverlayInitialSelection] = useState<PdOverlayInitialSelection | null>(null);

  const [appVersion, setAppVersion] = useState<'v1' | 'v2'>(() => {
    try {
      const saved = typeof window !== 'undefined' ? localStorage.getItem('astro_app_version_v1') : null;
      return saved === 'v2' ? 'v2' : 'v1';
    } catch {
      return 'v1';
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('astro_app_version_v1', appVersion);
    } catch {}
    const root = document.documentElement;
    if (appVersion === 'v1') {
      // V1 is permanently locked to the Quartz theme
      root.classList.remove('dark', 'theme-sapphire');
      root.classList.add('theme-quartz');
    } else {
      root.classList.add('dark', 'theme-sapphire');
      root.classList.remove('theme-quartz');
    }
  }, [appVersion]);
  // === [ADDON: NATAL_V1_END] ===

  useEffect(() => {
    try {
      sessionStorage.setItem('astro_active_tab_v1', activeTab);
    } catch {}
  }, [activeTab]);

  useEffect(() => {
    const onNavSettings = () => {
      setActiveTab('settings');
      try {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch {}
    };
    window.addEventListener('astro-navigate-settings', onNavSettings);
    return () => window.removeEventListener('astro-navigate-settings', onNavSettings);
  }, []);
  const [selectedChart, setSelectedChart] = useState<'D1' | 'D9'>('D1');
  const [copied, setCopied] = useState<string | null>(null);
  const [incomingPredictionContext, setIncomingPredictionContext] = useState<VedicHouseContext | null>(null);
  const [incomingPredictionProvider, setIncomingPredictionProvider] = useState<LLMProviderId>(() => {
    try {
      const saved = typeof window !== 'undefined' ? (localStorage.getItem('astro_llm_provider') as LLMProviderId) : null;
      if (saved) return saved;
    } catch {}
    return 'gemini_pro';
  });

  // Collapsible section toggles for South Indian Chart Visualizer (Sections 2, 3, 4, 5)
  const [expandChartGrid, setExpandChartGrid] = useState<boolean>(true);
  const [expandPlacementsTable, setExpandPlacementsTable] = useState<boolean>(true);
  const [expandOverviewHighlights, setExpandOverviewHighlights] = useState<boolean>(true);
  const [expandLifeHistory, setExpandLifeHistory] = useState<boolean>(true);
  const [expandRomanceCompatibility, setExpandRomanceCompatibility] = useState<boolean>(true);
  const [expandCareerIntelligence, setExpandCareerIntelligence] = useState<boolean>(true);
  const [expandAssetCapability, setExpandAssetCapability] = useState<boolean>(true);

  // Per-person Complete Life History LLM reports (Gemini & Fable stored separately & persisted per profile)
  const [lifeHistoryReportsByPerson, setLifeHistoryReportsByPerson] = useState<
    Record<string, LifeHistoryReportsByProvider>
  >(() => loadCachedLifeHistoriesMap());
  const [loadingLifeHistoryPersonId, setLoadingLifeHistoryPersonId] = useState<string | null>(null);

  // Per-person Romance Compatibility reports
  const [romanceReportsByPerson, setRomanceReportsByPerson] = useState<
    Record<string, RomanceReportsByProvider>
  >(() => loadCachedRomanceReportsMap());
  const [loadingRomancePersonId, setLoadingRomancePersonId] = useState<string | null>(null);
  const [romanceRunTriggerCounter, setRomanceRunTriggerCounter] = useState<number>(0);

  // Per-person Career Intelligence reports
  const [careerReportsByPerson, setCareerReportsByPerson] = useState<
    Record<string, CareerReportsByProvider>
  >(() => loadCachedCareerReportsMap());
  const [loadingCareerPersonId, setLoadingCareerPersonId] = useState<string | null>(null);
  const [careerRunTriggerCounter, setCareerRunTriggerCounter] = useState<number>(0);

  // Per-person Asset Capability reports
  const [assetReportsByPerson, setAssetReportsByPerson] = useState<
    Record<string, AssetReportsBySlot>
  >(() => loadCachedAssetReportsMap());
  const [loadingAssetPersonId, setLoadingAssetPersonId] = useState<string | null>(null);

  // Per-person General Question 2-Stage Blueprint + Real-Sky Mesh history
  const [generalQuestionsByPerson, setGeneralQuestionsByPerson] = useState<
    Record<string, SavedGeneralQuestionItem[]>
  >(() => loadCachedGeneralQuestionsMap());
  const [loadingGeneralQuestionsPersonId, setLoadingGeneralQuestionsPersonId] = useState<string | null>(null);

  // Mobile sidebar drawer state
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(false);

  // Resizable left navigation sidebar state (persistent in localStorage)
  const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('vedic_nav_sidebar_width');
      return saved ? Math.min(Math.max(parseInt(saved, 10), 220), 520) : 280;
    } catch {
      return 280;
    }
  });
  const [isDragging, setIsDragging] = useState<boolean>(false);

  // Dragging event listeners for sidebar resize
  useEffect(() => {
    if (!isDragging) return;

    const handleMouseMove = (e: MouseEvent) => {
      // Direct X coordinate gives the width since sidebar is pinned to left edge
      const newWidth = Math.min(Math.max(e.clientX, 220), 520);
      setSidebarWidth(newWidth);
    };

    const handleMouseUp = () => {
      setIsDragging(false);
      try {
        localStorage.setItem('vedic_nav_sidebar_width', sidebarWidth.toString());
      } catch {
        // ignore
      }
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
  }, [isDragging, sidebarWidth]);

  const handleResetSidebarWidth = () => {
    setSidebarWidth(280);
    try {
      localStorage.setItem('vedic_nav_sidebar_width', '280');
    } catch {
      // ignore
    }
  };

  // Active Native Profile (Directly loaded from authoritative store, no stale caching)
  const [activePersonId, setActivePersonId] = useState<string>('001ME');
  const [monthlySubViewMode, setMonthlySubViewMode] = useState<'grid' | 'report'>('grid');

  const [availablePersonIds, setAvailablePersonIds] = useState<string[]>(() => {
    return Object.keys(storedPersonsData);
  });

  const [registryVersion, setRegistryVersion] = useState(0);

  // Dynamically resolve active person profile & placements from registry/DB
  const activeRecord = useMemo(() => {
    return (
      ingestedPersonsRegistry[activePersonId] ||
      (storedPersonsData as any)[activePersonId] ||
      (storedPersonsData as any)['001ME']
    );
  }, [activePersonId, availablePersonIds, registryVersion]);

  const activeProfile = activeRecord.profile;

  // REST API Explorer States (Model 2)
  const defaultApiDateRange = getCurrentMonthDateRange();
  const [apiPersonId, setApiPersonId] = useState<string>(activePersonId);
  const [apiStartDate, setApiStartDate] = useState<string>(defaultApiDateRange.startDate);
  const [apiEndDate, setApiEndDate] = useState<string>(defaultApiDateRange.endDate);
  const [apiResponse, setApiResponse] = useState<HoroscopeApiResponse | null>(() =>
    executeHoroscopeTimelineQuery(activePersonId, defaultApiDateRange.startDate, defaultApiDateRange.endDate)
  );
  // Single unified handler when native ID is chosen from person_master
  const handleSelectPerson = async (newId: string) => {
    setActivePersonId(newId);
    setApiPersonId(newId);

    // 1. Fetch fresh record from DB
    await fetchPersonDetailsFromBackend(newId);
    setRegistryVersion(v => v + 1);

    // 2. Query timeline for new person
    const res = executeHoroscopeTimelineQuery(newId, apiStartDate, apiEndDate);
    setApiResponse(res);
  };

  // === [ADDON: NATAL_V1_START] ===
  const [symbolicLabels, setSymbolicLabels] = useState<Record<string, string>>(() => getCachedSymbolicLabels());
  const [runGates, setRunGates] = useState<Record<string, SectionRunGateState>>({});
  const [reportLocks, setReportLocks] = useState<Record<string, SectionReportLockState>>({});
  const [isEditingHeaderLabel, setIsEditingHeaderLabel] = useState<boolean>(false);
  const [headerLabelDraft, setHeaderLabelDraft] = useState<string>('');

  const refreshRunGateSnapshot = () => {
    fetchSectionRunGateSnapshot().then(snap => {
      setRunGates(snap.gates);
      setReportLocks(snap.locks);
    });
  };

  const refreshPersonsList = () => {
    syncPersonsFromBackend().then((ids) => {
      if (ids && ids.length > 0) {
        setAvailablePersonIds(ids);
        setRegistryVersion(v => v + 1);
        setActivePersonId(prev => {
          if (!ids.includes(prev)) {
            const fallbackId = ids[0];
            setApiPersonId(fallbackId);
            fetchPersonDetailsFromBackend(fallbackId).then(() => setRegistryVersion(v => v + 1));
            return fallbackId;
          }
          return prev;
        });
      }
    });
    fetchSymbolicLabels().then(labels => setSymbolicLabels(labels));
    refreshRunGateSnapshot();
  };

  useEffect(() => {
    refreshPersonsList();
    const onLabelsUpdated = (e: Event) => {
      const detail = (e as CustomEvent<Record<string, string>>)?.detail;
      if (detail && typeof detail === 'object') {
        setSymbolicLabels(detail);
      } else {
        fetchSymbolicLabels().then(labels => setSymbolicLabels(labels));
      }
    };
    const onGatesUpdated = (e: Event) => {
      const detail = (e as CustomEvent<Record<string, SectionRunGateState>>)?.detail;
      if (detail && typeof detail === 'object') {
        setRunGates(detail);
      } else {
        refreshRunGateSnapshot();
      }
    };
    const onLocksUpdated = (e: Event) => {
      const detail = (e as CustomEvent<Record<string, SectionReportLockState>>)?.detail;
      if (detail && typeof detail === 'object') {
        setReportLocks(detail);
      } else {
        refreshRunGateSnapshot();
      }
    };
    window.addEventListener('astro-persons-updated', refreshPersonsList);
    window.addEventListener('astro-labels-updated', onLabelsUpdated);
    window.addEventListener(RUN_GATES_UPDATED_EVENT, onGatesUpdated);
    window.addEventListener(RUN_GATE_LOCKS_UPDATED_EVENT, onLocksUpdated);
    return () => {
      window.removeEventListener('astro-persons-updated', refreshPersonsList);
      window.removeEventListener('astro-labels-updated', onLabelsUpdated);
      window.removeEventListener(RUN_GATES_UPDATED_EVENT, onGatesUpdated);
      window.removeEventListener(RUN_GATE_LOCKS_UPDATED_EVENT, onLocksUpdated);
    };
  }, []);

  // Load persisted Complete Life History & Romance Compatibility reports whenever active profile loads/changes
  useEffect(() => {
    let cancelled = false;
    setLoadingLifeHistoryPersonId(activePersonId);
    loadProfileLifeHistories(activePersonId)
      .then(loadedReports => {
        if (cancelled) return;
        setLifeHistoryReportsByPerson(prev => ({
          ...prev,
          [activePersonId]: loadedReports || {}
        }));
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingLifeHistoryPersonId(prev => (prev === activePersonId ? null : prev));
        }
      });

    setLoadingRomancePersonId(activePersonId);
    loadProfileRomanceReports(activePersonId)
      .then(loadedRomance => {
        if (cancelled) return;
        setRomanceReportsByPerson(prev => ({
          ...prev,
          [activePersonId]: loadedRomance || {}
        }));
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingRomancePersonId(prev => (prev === activePersonId ? null : prev));
        }
      });

    setLoadingCareerPersonId(activePersonId);
    loadProfileCareerReports(activePersonId)
      .then(loadedCareer => {
        if (cancelled) return;
        setCareerReportsByPerson(prev => ({
          ...prev,
          [activePersonId]: loadedCareer || {}
        }));
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingCareerPersonId(prev => (prev === activePersonId ? null : prev));
        }
      });

    setLoadingAssetPersonId(activePersonId);
    loadProfileAssetReports(activePersonId)
      .then(loadedAssets => {
        if (cancelled) return;
        setAssetReportsByPerson(prev => ({
          ...prev,
          [activePersonId]: loadedAssets || {}
        }));
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingAssetPersonId(prev => (prev === activePersonId ? null : prev));
        }
      });

    setLoadingGeneralQuestionsPersonId(activePersonId);
    loadProfileGeneralQuestions(activePersonId)
      .then(loadedQs => {
        if (cancelled) return;
        setGeneralQuestionsByPerson(prev => ({
          ...prev,
          [activePersonId]: loadedQs || []
        }));
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingGeneralQuestionsPersonId(prev => (prev === activePersonId ? null : prev));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activePersonId]);

  const activeSymbolicLabel = symbolicLabels[activePersonId] || '';
  const activeRunGate = getRunGateForPerson(runGates, activePersonId);
  const activeReportLock = getReportLockForPerson(reportLocks, activePersonId);
  const handleSaveHeaderLabel = async () => {
    const updated = await saveSymbolicLabel(activePersonId, headerLabelDraft);
    setSymbolicLabels(updated);
    setIsEditingHeaderLabel(false);
  };
  // === [ADDON: NATAL_V1_END] ===

  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopied(label);
    setTimeout(() => setCopied(null), 2500);
  };

  const downloadFile = (filename: string, content: string, type: string) => {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Natal placements for selected chart and active person
  const currentChartPlacements = useMemo(() => {
    const placements = activeRecord.placements || sampleNatalPlacements;
    return placements.filter(p => p.chart_type === selectedChart);
  }, [selectedChart, activeRecord]);

  // Lagna sign index for currently selected chart and active person
  const lagnaPlacement = currentChartPlacements.find(p => p.body_name === 'Lagna');
  const lagnaSignIndex = useMemo(() => {
    if (!lagnaPlacement) return 9;
    const rName = (lagnaPlacement.rashi_name || '').toLowerCase();
    const cell = SOUTH_INDIAN_CELLS.find(c => {
      const eSign = c.engSign.toLowerCase();
      return rName.includes(eSign.split(' ')[0]) || eSign.includes(rName.split(' ')[0]);
    });
    return cell ? cell.signIndex : 9;
  }, [lagnaPlacement]);

  const activeLifeHistoryReports = lifeHistoryReportsByPerson[activePersonId] || {};
  const activeRomanceReports = romanceReportsByPerson[activePersonId] || {};
  const activeCareerReports = careerReportsByPerson[activePersonId] || {};
  const activeAssetReports = assetReportsByPerson[activePersonId] || {};
  const activeGeneralQuestions = generalQuestionsByPerson[activePersonId] || [];

  return (
    <div className="min-h-screen glass-canvas text-slate-900 dark:text-slate-100 flex flex-col font-sans transition-colors duration-200 print:bg-white print:text-slate-900">
      {/* Top 3D Glass Header: Left = Om + Vel Spear (No Home button), Center = Om only (No Horoscope Engine), Right = Theme Switcher + Active ID */}
      <header className="glass-header-slab sticky top-0 z-50 print:hidden">
        <div className="w-full px-4 sm:px-6 lg:px-8 py-3 grid grid-cols-3 items-center gap-2 sm:gap-4">
          {/* Left: ONLY Om + Lord Muruga's Vel Spear */}
          <div className="flex items-center justify-start shrink-0">
            <button
              type="button"
              onClick={() => {
                setActiveTab('charts');
                setSidebarOpen(false);
              }}
              className="glass-control flex items-center gap-2 px-3 py-1.5 rounded-xl text-amber-700 dark:text-amber-300 hover:brightness-105 transition cursor-pointer shrink-0"
              title="ௐ · Vel (Return to Chart)"
            >
              <span className="font-bold text-base sm:text-lg leading-none">ௐ</span>
              <svg
                viewBox="0 0 24 24"
                className="w-4 h-4 sm:w-5 sm:h-5 fill-current drop-shadow-sm"
              >
                <path d="M12 2 C10 6 7 9 7 13 C7 15.5 9 17 11 17.5 L11 22 L13 22 L13 17.5 C15 17 17 15.5 17 13 C17 9 14 6 12 2 Z M12 5 C13 7.5 14.5 10 14.5 13 C14.5 14.5 13.5 15.5 12 15.8 C10.5 15.5 9.5 14.5 9.5 13 C9.5 10 11 7.5 12 5 Z" />
              </svg>
            </button>
          </div>

          {/* Center: ONLY Om (ௐ) */}
          <div className="flex items-center justify-center text-center mx-auto min-w-0">
            <span className="text-2xl sm:text-3xl font-extrabold tracking-tight text-amber-700 dark:text-amber-300 drop-shadow-sm leading-none select-none">
              ௐ
            </span>
          </div>

          {/* Right: App Version Switcher (V1 | V2) + Active Native ID + Mobile Menu */}
          <div className="flex items-center justify-end gap-2 sm:gap-2.5 shrink-0">
            {/* Switchable V1 (Quartz Locked) | V2 (Enhanced) Toggle */}
            <div
              className="glass-segmented flex items-center p-0.5 rounded-xl shrink-0"
              role="group"
              aria-label="App Version Switcher"
            >
              <button
                type="button"
                onClick={() => setAppVersion('v1')}
                className={`px-3 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                  appVersion === 'v1'
                    ? 'glass-nav-active text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
                title="Open V1 (Stable, locked to Quartz theme)"
              >
                V1
              </button>
              <button
                type="button"
                onClick={() => setAppVersion('v2')}
                className={`px-3 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                  appVersion === 'v2'
                    ? 'glass-nav-active text-amber-100'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
                title="Open V2 (Enhanced UI & experience, shared data)"
              >
                V2
              </button>
            </div>

            {/* === [ADDON: NATAL_V1_START] === */}
            {/* Active Native ID Dropdown with Symbolic Label */}
            <div className="glass-control relative flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 transition">
              <User className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
              <select
                value={activePersonId}
                onChange={(e) => {
                  setIsEditingHeaderLabel(false);
                  handleSelectPerson(e.target.value);
                }}
                className="bg-transparent text-amber-900 dark:text-amber-200 font-bold text-xs focus:outline-none cursor-pointer pr-1 max-w-[160px] sm:max-w-[240px]"
                title="Choose person ID (with symbolic label)"
              >
                {availablePersonIds.map(id => {
                  const lbl = symbolicLabels[id];
                  return (
                    <option key={id} value={id} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-medium">
                      {lbl ? `${id} — ${lbl}` : id}
                    </option>
                  );
                })}
              </select>
              <button
                type="button"
                onClick={() => {
                  if (isEditingHeaderLabel) {
                    setIsEditingHeaderLabel(false);
                  } else {
                    setHeaderLabelDraft(activeSymbolicLabel);
                    setIsEditingHeaderLabel(true);
                  }
                }}
                className="p-1 rounded-md text-slate-500 dark:text-slate-300 hover:text-amber-700 dark:hover:text-amber-300 hover:bg-black/5 dark:hover:bg-white/10 transition cursor-pointer shrink-0"
                title="Mark or rename symbolic person label (app-only, never sent to LLM)"
              >
                <Tag className="w-3.5 h-3.5" />
              </button>

              {isEditingHeaderLabel && (
                <div className="glass-panel absolute right-0 top-full mt-2 z-50 w-72 rounded-2xl p-3 space-y-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-amber-800 dark:text-amber-300 font-mono">Label for {activePersonId}</span>
                    <span className="text-emerald-700 dark:text-emerald-400 font-medium">App UI only</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={headerLabelDraft}
                      onChange={e => setHeaderLabelDraft(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleSaveHeaderLabel();
                        } else if (e.key === 'Escape') {
                          setIsEditingHeaderLabel(false);
                        }
                      }}
                      placeholder="e.g. Person A, Father, Self"
                      className="glass-control flex-1 min-w-0 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-400"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={handleSaveHeaderLabel}
                      className="glass-btn-primary p-1.5 rounded-lg text-slate-950 cursor-pointer"
                      title="Save symbolic label"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsEditingHeaderLabel(false)}
                      className="glass-control p-1.5 rounded-lg text-slate-700 dark:text-slate-300 cursor-pointer"
                      title="Cancel"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
            {/* === [ADDON: NATAL_V1_END] === */}

            {/* Mobile hamburger menu toggle */}
            <button
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="lg:hidden glass-control p-2 rounded-xl text-amber-700 dark:text-amber-300 cursor-pointer shrink-0"
              title="Toggle Navigation Menu"
            >
              {sidebarOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </header>

      {/* Main Two-Column Layout (Redrawn 3D Frosted Glass Navigation + Main Workspace) */}
      <div className="flex-1 flex flex-col lg:flex-row w-full min-h-[calc(100vh-57px)] print:block print:min-h-0">
        {/* Left-Hand Side Navigation Sidebar (Draggable & Resizable 3D Glass Rail) */}
        <aside
          style={{ width: typeof window !== 'undefined' && window.innerWidth >= 1024 ? `${sidebarWidth}px` : undefined }}
          className={`flex-shrink-0 glass-panel border-y-0 border-l-0 flex flex-col justify-between z-30 transition-[width] print:hidden ${
            isDragging ? '!transition-none select-none' : ''
          } ${
            sidebarOpen
              ? 'block fixed inset-y-0 left-0 top-[57px] w-72 p-4 overflow-y-auto z-40'
              : 'hidden lg:flex p-4 xl:p-5 overflow-y-auto'
          }`}
        >
          {/* Left Navigation Menu Links */}
          <div className="space-y-2">
            <div className="px-2 pb-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
              Navigation
            </div>
            {[
              { id: 'charts', label: 'Chart', icon: Compass },
              { id: 'monthly', label: 'Monthly View', icon: CalendarDays },
              { id: 'overlay', label: appVersion === 'v2' ? 'Dasa Bhukti Predictions' : 'Overlay', icon: Crosshair },
              { id: 'ask_transit', label: 'Ask About Transit', icon: Orbit },
              // === [ADDON: NATAL_V1_START] ===
              { id: 'natal_v1', label: 'Natal v1 Studio', icon: Layers },
              // === [ADDON: NATAL_V1_END] ===
              { id: 'general_question', label: appVersion === 'v2' ? 'Ask a Question' : 'Questioning', icon: HelpCircle },
              { id: 'report', label: 'Prediction Studio', icon: FileText },
              { id: 'api', label: 'Query Studio', icon: Server },
              { id: 'settings', label: 'Settings', icon: Settings },
            ].map(tab => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => {
                    setActiveTab(tab.id as any);
                    setSidebarOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all duration-150 text-left cursor-pointer ${
                    isActive
                      ? 'glass-nav-active text-white dark:text-amber-100 font-bold'
                      : 'glass-nav-item text-slate-700 dark:text-sky-100/90 hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-white dark:text-amber-300' : 'text-amber-700 dark:text-amber-400'
                    }`}
                  />
                  <span className="truncate">{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Bottom Resize & Reset Indicator */}
          <div className="pt-4 mt-6 border-t border-slate-300/60 dark:border-white/10 hidden lg:flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 select-none">
            <span className="flex items-center gap-1">
              <GripVertical className="w-3 h-3 text-amber-700 dark:text-amber-400/80" />
              <span className="tabular-nums">Width ({sidebarWidth}px)</span>
            </span>
            <button
              onClick={handleResetSidebarWidth}
              className="hover:text-amber-700 dark:hover:text-amber-300 transition cursor-pointer p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 flex items-center gap-1 text-[11px]"
              title="Reset width to default 280px"
            >
              <RotateCcw className="w-2.5 h-2.5" />
              <span>Reset</span>
            </button>
          </div>
        </aside>

        {/* Draggable & Resizable Vertical Divider Splitter */}
        <div
          onMouseDown={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDoubleClick={handleResetSidebarWidth}
          className={`hidden lg:flex flex-col items-center justify-center w-2.5 -ml-1.5 cursor-col-resize z-40 select-none group relative transition-colors print:hidden ${
            isDragging ? 'bg-amber-500/30' : 'hover:bg-amber-500/20'
          }`}
          title="Click and drag to resize left navigation (Double-click to reset)"
        >
          <div
            className={`w-1 rounded-full transition-all flex flex-col items-center justify-center gap-1 ${
              isDragging
                ? 'h-14 bg-amber-500 shadow-lg shadow-amber-500/50'
                : 'h-8 bg-slate-400/50 dark:bg-slate-600/70 group-hover:bg-amber-500/80 group-hover:h-12'
            }`}
          >
            <GripVertical className="w-2.5 h-2.5 text-slate-700 dark:text-slate-300" />
          </div>
        </div>

        {/* Mobile backdrop */}
        {sidebarOpen && (
          <div
            onClick={() => setSidebarOpen(false)}
            className="fixed inset-0 bg-black/50 backdrop-blur-xs z-30 lg:hidden print:hidden"
          />
        )}

        {/* Main Content Area */}
        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 space-y-6 print:p-0 print:space-y-0">

        {/* TAB 0: REST API QUERY (MODEL 2) */}
        {activeTab === 'api' && (
          <RestApiStudio
            key={activePersonId}
            apiPersonId={apiPersonId}
            setApiPersonId={setApiPersonId}
            apiStartDate={apiStartDate}
            setApiStartDate={setApiStartDate}
            apiEndDate={apiEndDate}
            setApiEndDate={setApiEndDate}
            apiResponse={apiResponse}
            setApiResponse={setApiResponse}
            copyToClipboard={copyToClipboard}
            copied={copied}
            downloadFile={downloadFile}
          />
        )}

        {/* TAB 1 (V2): ENHANCED 3-SECTION CHART VIEW (MASTER + ROLLING DIVISIONALS + OVERVIEW) */}
        {activeTab === 'charts' && appVersion === 'v2' && (
          <V2ChartExperience
            key={`v2-${activePersonId}`}
            profile={activeProfile}
            symbolicLabel={activeSymbolicLabel}
            placements={activeRecord.placements || sampleNatalPlacements}
            enrichment={(activeRecord as any).enrichment}
            onEditSymbolicLabel={() => {
              setHeaderLabelDraft(activeSymbolicLabel);
              setIsEditingHeaderLabel(true);
            }}
          />
        )}

        {/* TAB 1 (V1 — UNTOUCHED, QUARTZ LOCKED): D1 & D9 CHARTS VISUALIZER WITH INTEGRATED HOROSCOPE OVERVIEW */}
        {activeTab === 'charts' && appVersion === 'v1' && (
          <div key={activePersonId} className="space-y-6">
            {/* Quick Section View Controls for South Indian Chart Visualizer */}
            <div className="glass-panel flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-2xl text-xs">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-slate-600 dark:text-slate-300 font-semibold flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                  <span>Chart Visualizer Sections:</span>
                </span>

                <button
                  onClick={() => setExpandChartGrid(!expandChartGrid)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                    expandChartGrid
                      ? 'bg-cyan-500/15 text-cyan-800 dark:text-cyan-200 border border-cyan-600/40 dark:border-cyan-400/40 shadow-sm'
                      : 'glass-control text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span>2. 4x4 Grid</span>
                  {expandChartGrid ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </button>
                <button
                  onClick={() => setExpandPlacementsTable(!expandPlacementsTable)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                    expandPlacementsTable
                      ? 'bg-amber-500/15 text-amber-800 dark:text-amber-200 border border-amber-600/40 dark:border-amber-400/40 shadow-sm'
                      : 'glass-control text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span>3. Placements Table</span>
                  {expandPlacementsTable ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </button>
                <button
                  onClick={() => setExpandOverviewHighlights(!expandOverviewHighlights)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                    expandOverviewHighlights
                      ? 'bg-purple-500/15 text-purple-800 dark:text-purple-200 border border-purple-600/40 dark:border-purple-400/40 shadow-sm'
                      : 'glass-control text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span>4. Horoscope Overview</span>
                  {expandOverviewHighlights ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </button>
                <button
                  onClick={() => setExpandLifeHistory(!expandLifeHistory)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                    expandLifeHistory
                      ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border border-emerald-600/40 dark:border-emerald-400/40 shadow-sm'
                      : 'glass-control text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span>5. Life History (AI)</span>
                  {expandLifeHistory ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </button>
              </div>
            </div>

            {/* SECTION 1: 1. Chart Selector Ribbon (3D Glass Header) */}
            <div className="glass-panel rounded-2xl overflow-hidden">
              <div className="glass-header-slab px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="glass-control w-8 h-8 rounded-xl flex items-center justify-center text-amber-700 dark:text-amber-300 shrink-0">
                    <Compass className="w-4 h-4" />
                  </div>
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white tracking-tight">
                    1. Chart Selector
                  </h3>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  {/* Chart selector toggle */}
                  <div className="glass-segmented flex items-center p-1 rounded-xl">
                    <button
                      onClick={() => setSelectedChart('D1')}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                        selectedChart === 'D1'
                          ? 'glass-nav-active text-white dark:text-amber-100'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      D1
                    </button>
                    <button
                      onClick={() => setSelectedChart('D9')}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                        selectedChart === 'D9'
                          ? 'glass-nav-active text-white dark:text-amber-100'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      D9
                    </button>
                  </div>

                  {/* Romance Compatibility Quick-Run Icon (Hidden unless enabled in Natal v1 Studio & no saved report exists) */}
                  {activeRunGate.love && !activeReportLock.love && !Object.values(activeRomanceReports).some(r => r?.success === true) && (
                    <button
                      type="button"
                      onClick={() => {
                        setExpandRomanceCompatibility(true);
                        setRomanceRunTriggerCounter(c => c + 1);
                        setTimeout(() => {
                          document
                            .getElementById('romance-compatibility-section')
                            ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }, 80);
                      }}
                      className="w-9 h-9 rounded-xl flex items-center justify-center bg-rose-600 hover:bg-rose-500 text-white shadow border-t border-rose-300/40 transition cursor-pointer shrink-0"
                      title="Run Romance Compatibility & Partner Profile (1 run enabled)"
                      aria-label="Run Romance Compatibility"
                    >
                      <Heart className="w-4 h-4" />
                    </button>
                  )}

                  {/* Career Intelligence Quick-Run Icon (Hidden unless enabled in Natal v1 Studio & no saved report exists) */}
                  {activeRunGate.career && !activeReportLock.career && !Object.values(activeCareerReports).some(r => r?.success === true) && (
                    <button
                      type="button"
                      onClick={() => {
                        setExpandCareerIntelligence(true);
                        setCareerRunTriggerCounter(c => c + 1);
                        setTimeout(() => {
                          document
                            .getElementById('career-intelligence-section')
                            ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }, 80);
                      }}
                      className="w-9 h-9 rounded-xl flex items-center justify-center bg-indigo-600 hover:bg-indigo-500 text-white shadow border-t border-indigo-300/40 transition cursor-pointer shrink-0"
                      title="Run Career, Earning Peak & Network Intelligence (1 run enabled)"
                      aria-label="Run Career Intelligence"
                    >
                      <Briefcase className="w-4 h-4" />
                    </button>
                  )}

                  {/* Asset Capability Quick-Jump Icon (Hidden unless enabled in Natal v1 Studio & no saved report exists) */}
                  {activeRunGate.asset && !activeReportLock.asset && !Object.values(activeAssetReports).some(r => r?.success === true) && (
                    <button
                      type="button"
                      onClick={() => {
                        setExpandAssetCapability(true);
                        setTimeout(() => {
                          document
                            .getElementById('asset-capability-section')
                            ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }, 80);
                      }}
                      className="w-9 h-9 rounded-xl flex items-center justify-center bg-emerald-600 hover:bg-emerald-500 text-white shadow border-t border-emerald-300/40 transition cursor-pointer shrink-0"
                      title="Asset Capability unlocked (1 run enabled)"
                      aria-label="Asset Capability"
                    >
                      <Landmark className="w-4 h-4" />
                    </button>
                  )}

                  {/* Download PDF Report Button (Icon Only) */}
                  <button
                    type="button"
                    onClick={() =>
                      downloadChartReportPdf({
                        profile: activeProfile,
                        symbolicLabel: activeSymbolicLabel,
                        placements: activeRecord.placements || sampleNatalPlacements
                      })
                    }
                    className="glass-btn-primary w-9 h-9 rounded-xl flex items-center justify-center text-slate-950 transition cursor-pointer shrink-0"
                    title="Download A4 PDF Report"
                    aria-label="Download PDF"
                  >
                    <Download className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* SECTION 2: The South Indian 4x4 Grid */}
            <div className="w-full glass-panel rounded-2xl overflow-hidden transition-all">
                <div
                  onClick={() => setExpandChartGrid(!expandChartGrid)}
                  className="glass-header-slab p-3.5 sm:p-4 flex items-center justify-between cursor-pointer select-none"
                >
                  <div className="flex items-center gap-2">
                    <Compass className="w-4 h-4 text-cyan-700 dark:text-cyan-300" />
                    <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                      2. South Indian 4x4 Layout ({selectedChart} · {selectedChart === 'D1' ? 'Rashi' : 'Navamsha'})
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    {expandChartGrid && (
                      <div className="hidden sm:flex items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
                        <span className="flex items-center gap-1.5 text-cyan-700 dark:text-cyan-300 font-medium">
                          <span className="w-2.5 h-2.5 rounded-full bg-cyan-500/25 border border-cyan-600 dark:border-cyan-400" />
                          Lagna (House 1)
                        </span>
                        <span className="flex items-center gap-1.5 text-amber-700 dark:text-amber-300 font-medium">
                          <span className="w-2.5 h-2.5 rounded-full bg-amber-500/25 border border-amber-600 dark:border-amber-400" />
                          (வ / R) Retrograde
                        </span>
                      </div>
                    )}
                    <button
                      className="glass-control p-1.5 rounded-lg text-slate-700 dark:text-slate-300 transition cursor-pointer"
                      title={expandChartGrid ? "Minimize 4x4 Chart" : "Expand 4x4 Chart"}
                    >
                      {expandChartGrid ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {expandChartGrid && (
                  <div className="p-4 sm:p-6">
                    {/* 4x4 3D Frosted Glass Grid */}
                    <div className="glass-chart-grid grid grid-cols-4 grid-rows-4 gap-2.5 aspect-square max-w-lg mx-auto p-3 rounded-2xl">
                  {[0, 1, 2, 3].map(rowIdx =>
                    [0, 1, 2, 3].map(colIdx => {
                      // Center 2x2 cells — cleanly without Om Muruga / Rasi Kattam banner text
                      if ((rowIdx === 1 || rowIdx === 2) && (colIdx === 1 || colIdx === 2)) {
                        if (rowIdx === 1 && colIdx === 1) {
                          return (
                            <div
                              key={`${rowIdx}-${colIdx}`}
                              className="col-span-2 row-span-2 glass-header-slab rounded-xl flex flex-col items-center justify-center p-4 text-center"
                            >
                              <div className="text-3xl font-extrabold text-amber-700 dark:text-amber-300 leading-none mb-2">
                                ௐ
                              </div>
                              <div className="text-sm font-bold text-slate-900 dark:text-white">
                                {selectedChart === 'D1' ? 'D1 · Rashi' : 'D9 · Navamsha'}
                              </div>
                              {/* === [ADDON: NATAL_V1_START] === */}
                              <div className="mt-1.5 text-xs font-mono font-semibold text-amber-800 dark:text-amber-200 max-w-full truncate">
                                {activeSymbolicLabel ? `${activePersonId} · ${activeSymbolicLabel}` : activePersonId}
                              </div>
                              {/* === [ADDON: NATAL_V1_END] === */}
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 font-mono">
                                Lagna = House 1 &bull; Clockwise 1–12
                              </div>
                            </div>
                          );
                        }
                        return null;
                      }

                      // Perimeter cell
                      const cellDef = SOUTH_INDIAN_CELLS.find(c => c.r === rowIdx && c.c === colIdx);
                      if (!cellDef) return null;

                      // Placements in this cell
                      const occupants = currentChartPlacements.filter(p => p.rashi_name === cellDef.engSign);
                      const isLagnaCell = occupants.some(p => p.body_name === 'Lagna');
                      const houseNum = ((cellDef.signIndex - lagnaSignIndex + 12) % 12) + 1;

                      return (
                        <div
                          key={`${rowIdx}-${colIdx}`}
                          className={`relative rounded-xl p-2 flex flex-col justify-between transition-all ${
                            isLagnaCell ? 'glass-chart-cell-lagna' : 'glass-chart-cell'
                          }`}
                        >
                          {/* Header: Tamil Sign & Calculated House */}
                          <div className="flex items-start justify-between gap-1 leading-none">
                            <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                              {cellDef.tamilName}
                            </span>
                            <span
                              className={`text-[10px] font-mono font-bold tabular-nums ${
                                isLagnaCell
                                  ? 'text-cyan-800 dark:text-cyan-200'
                                  : 'text-slate-500 dark:text-slate-400'
                              }`}
                              title={`House ${houseNum} relative to Lagna`}
                            >
                              H{houseNum}
                            </span>
                          </div>

                          {/* Occupant Bodies */}
                          <div className="my-auto space-y-1">
                            {occupants.map(occ => (
                              <div
                                key={occ.body_name}
                                className={`text-[11px] font-bold px-1.5 py-0.5 rounded-md flex items-center justify-between ${
                                  occ.body_name === 'Lagna'
                                    ? 'bg-cyan-500/20 text-cyan-900 dark:text-cyan-200 border border-cyan-600/30 dark:border-cyan-400/30'
                                    : 'bg-black/5 dark:bg-white/10 text-amber-800 dark:text-amber-200 border border-slate-300/60 dark:border-white/10'
                                }`}
                              >
                                <span>{occ.body_name}</span>
                                {occ.is_retrograde && (
                                  <span className="text-[9px] text-rose-700 dark:text-rose-300 font-extrabold" title="Retrograde (வக்ரம்)">
                                    (வ/R)
                                  </span>
                                )}
                              </div>
                            ))}
                            {occupants.length === 0 && (
                              <div className="text-[10px] text-slate-400 dark:text-slate-500 italic text-center py-2">
                                Empty
                              </div>
                            )}
                          </div>

                          {/* Footer: English abbreviation */}
                          <div className="text-[9px] text-slate-500 dark:text-slate-400 truncate">
                            {cellDef.engSign.split(' ')[0]}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

            {/* SECTION 3: Redrawn 3D Frosted Glass Placements Table */}
            <div className="w-full glass-panel rounded-2xl overflow-hidden transition-all">
            <div
              onClick={() => setExpandPlacementsTable(!expandPlacementsTable)}
              className="glass-header-slab p-3.5 sm:p-4 flex items-center justify-between cursor-pointer select-none"
            >
              <div className="flex items-center gap-2">
                <Table className="w-4 h-4 text-amber-700 dark:text-amber-300" />
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                  3. {selectedChart} Placements Detail (natal_placement_detail)
                </h4>
              </div>
              <div className="flex items-center gap-2.5">
                <span className="text-xs font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                  {currentChartPlacements.length} Bodies
                </span>
                <button
                  className="glass-control p-1.5 rounded-lg text-slate-700 dark:text-slate-300 transition cursor-pointer"
                  title={expandPlacementsTable ? "Minimize Table" : "Expand Table"}
                >
                  {expandPlacementsTable ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {expandPlacementsTable && (
              <div className="p-4 sm:p-5 space-y-4">
                <div className="glass-table-wrap overflow-x-auto max-h-[460px] overflow-y-auto rounded-xl">
                  <table className="w-full text-left text-xs">
                    <thead className="glass-thead text-slate-700 dark:text-slate-200 sticky top-0 z-10 text-xs">
                      <tr>
                        <th className="py-3 px-4 font-bold">Body Name</th>
                        <th className="py-3 px-4 font-bold">Sign (Rashi)</th>
                        <th className="py-3 px-4 font-bold text-center">House</th>
                        {selectedChart === 'D1' && (
                          <>
                            <th className="py-3 px-4 font-bold">Star &amp; Pada</th>
                            <th className="py-3 px-4 font-bold text-right">Sputa</th>
                          </>
                        )}
                        <th className="py-3 px-4 font-bold text-center">Retro</th>
                      </tr>
                    </thead>
                    <tbody className="glass-tbody text-slate-800 dark:text-slate-200">
                      {currentChartPlacements
                        .sort((a, b) => a.house_number - b.house_number)
                        .map(p => (
                          <tr key={p.body_name}>
                            <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                              <span className="inline-flex items-center gap-1.5">
                                <span>{p.body_name}</span>
                                {p.body_name === 'Lagna' && (
                                  <span className="text-[11px] font-mono font-bold text-cyan-700 dark:text-cyan-300">
                                    · Asc
                                  </span>
                                )}
                              </span>
                            </td>
                            <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                              {p.rashi_name}
                            </td>
                            <td className="py-2.5 px-4 text-center font-mono font-bold text-amber-700 dark:text-amber-300 tabular-nums">
                              H{p.house_number}
                            </td>
                            {selectedChart === 'D1' && (
                              <>
                                <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                  {p.nakshatra_name
                                    ? `${p.nakshatra_name}${
                                        getStarLordShort(p.nakshatra_name)
                                          ? ` (${getStarLordShort(p.nakshatra_name)})`
                                          : ''
                                      }${p.pada ? ` · P${p.pada}` : ''}`
                                    : '-'}
                                </td>
                                <td className="py-2.5 px-4 text-right font-mono text-cyan-700 dark:text-cyan-300 tabular-nums">
                                  {p.degree_sputa || '-'}
                                </td>
                              </>
                            )}
                            <td className="py-2.5 px-4 text-center">
                              {p.is_retrograde ? (
                                <span className="text-xs font-bold text-rose-700 dark:text-rose-400">
                                  Yes
                                </span>
                              ) : (
                                <span className="text-slate-400 dark:text-slate-500">-</span>
                              )}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

        {/* SECTION 4: Native's Horoscope Overview Highlights */}
        <div className="glass-panel rounded-2xl overflow-hidden transition-all">
          <div
            onClick={() => setExpandOverviewHighlights(!expandOverviewHighlights)}
            className="glass-header-slab p-3.5 sm:p-4 flex items-center justify-between cursor-pointer select-none"
          >
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-700 dark:text-amber-300" />
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                4. Horoscope Overview &amp; Native Profile Highlights
              </h4>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-xs font-mono font-semibold text-amber-800 dark:text-amber-200">
                {/* === [ADDON: NATAL_V1_START] === */}
                {activeSymbolicLabel ? `${activeSymbolicLabel} · ${activeProfile.person_id}` : `${activeProfile.person_name} · ${activeProfile.person_id}`}
                {/* === [ADDON: NATAL_V1_END] === */}
              </span>
              <button
                className="glass-control p-1.5 rounded-lg text-slate-700 dark:text-slate-300 transition cursor-pointer"
                title={expandOverviewHighlights ? "Minimize Overview" : "Expand Overview"}
              >
                {expandOverviewHighlights ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {expandOverviewHighlights && (
            <div className="p-4 sm:p-5">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {/* Card 1: Person Master Highlights */}
                <div className="glass-subpanel rounded-2xl p-5 space-y-4">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-300/60 dark:border-white/10">
                    <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                      <Database className="w-4 h-4 text-amber-700 dark:text-amber-300" />
                      person_master
                    </div>
                    <span className="text-xs font-mono font-bold text-amber-800 dark:text-amber-200">
                      ID: {activeProfile.person_id}
                    </span>
                  </div>
                  <div className="space-y-2.5 text-xs">
                    <div className="flex justify-between items-center py-1 border-b border-slate-300/40 dark:border-white/10 gap-2">
                      <span className="text-slate-600 dark:text-slate-400">Symbolic Label / Name</span>
                      {/* === [ADDON: NATAL_V1_START] === */}
                      <button
                        type="button"
                        onClick={() => {
                          setHeaderLabelDraft(activeSymbolicLabel);
                          setIsEditingHeaderLabel(true);
                        }}
                        className="inline-flex items-center gap-1 font-semibold text-slate-900 dark:text-slate-100 hover:text-amber-700 dark:hover:text-amber-300 cursor-pointer transition"
                        title="Click to set or rename symbolic label"
                      >
                        <span>{activeSymbolicLabel || activeProfile.person_name}</span>
                        <Edit3 className="w-3 h-3 text-amber-700 dark:text-amber-400" />
                      </button>
                      {/* === [ADDON: NATAL_V1_END] === */}
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-300/40 dark:border-white/10">
                      <span className="text-slate-600 dark:text-slate-400">Calculated Age</span>
                      {/* === [ADDON: NATAL_V1_START] === */}
                      <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                        {activeProfile.age != null ? `${activeProfile.age} yrs` : 'Redacted (PII-Free)'}
                      </span>
                      {/* === [ADDON: NATAL_V1_END] === */}
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-300/40 dark:border-white/10">
                      <span className="text-slate-600 dark:text-slate-400">Birth Lagna</span>
                      <span className="font-semibold text-cyan-800 dark:text-cyan-300">{activeProfile.birth_lagna}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-300/40 dark:border-white/10">
                      <span className="text-slate-600 dark:text-slate-400">Birth Rashi</span>
                      <span className="font-semibold text-rose-700 dark:text-rose-300">{activeProfile.birth_rashi}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-300/40 dark:border-white/10">
                      <span className="text-slate-600 dark:text-slate-400">Birth Star &amp; Pada</span>
                      <span className="font-semibold text-emerald-800 dark:text-emerald-300">
                        {activeProfile.birth_star} (Pada {activeProfile.birth_star_pada})
                      </span>
                    </div>
                    <div className="flex justify-between py-1">
                      <span className="text-slate-600 dark:text-slate-400">Starting Dasha Lord</span>
                      <span className="font-semibold text-purple-800 dark:text-purple-300">{activeProfile.starting_dasha_lord}</span>
                    </div>
                  </div>
                </div>

                {/* Card 2: Dasha Balance Info */}
                <div className="glass-subpanel rounded-2xl p-5 space-y-4">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-300/60 dark:border-white/10">
                    <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                      <Calendar className="w-4 h-4 text-purple-700 dark:text-purple-300" />
                      Dasha Balance (ஆதியில் வந்த இருப்பு)
                    </div>
                    <span className="text-xs font-mono text-purple-700 dark:text-purple-300">
                      Birth Balance
                    </span>
                  </div>
                  <div className="glass-control p-3 rounded-xl text-xs text-slate-800 dark:text-slate-200 font-mono">
                    {activeProfile.dasha_balance_text || `${activeProfile.dasha_balance_years}y ${activeProfile.dasha_balance_months}m ${activeProfile.dasha_balance_days}d`}
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="glass-control p-2.5 rounded-xl">
                      <div className="text-lg font-bold text-amber-700 dark:text-amber-300 tabular-nums">{activeProfile.dasha_balance_years}</div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-400">Years</div>
                    </div>
                    <div className="glass-control p-2.5 rounded-xl">
                      <div className="text-lg font-bold text-amber-700 dark:text-amber-300 tabular-nums">{activeProfile.dasha_balance_months}</div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-400">Months</div>
                    </div>
                    <div className="glass-control p-2.5 rounded-xl">
                      <div className="text-lg font-bold text-amber-700 dark:text-amber-300 tabular-nums">{activeProfile.dasha_balance_days}</div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-400">Days</div>
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-tight">
                    Balance remaining at birth for starting lord {activeProfile.starting_dasha_lord}.
                  </p>
                </div>

                {/* Card 3: Panchanga Details */}
                <div className="glass-subpanel rounded-2xl p-5 space-y-4">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-300/60 dark:border-white/10">
                    <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                      <Compass className="w-4 h-4 text-cyan-700 dark:text-cyan-300" />
                      Panchanga (பஞ்சாங்கம்)
                    </div>
                    <span className="text-xs font-mono text-slate-600 dark:text-slate-400">
                      Birth Panchanga
                    </span>
                  </div>
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between py-1 border-b border-slate-300/40 dark:border-white/10">
                      <span className="text-slate-600 dark:text-slate-400">Tithi (திதி)</span>
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {activeProfile.person_id === '001ME' ? 'கிருஷ்ணபட்ச தசமி (36.54 நாழிகை)' : 'கிருஷ்ணபட்ச பஞ்சமி (28.12 நாழிகை)'}
                      </span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-300/40 dark:border-white/10">
                      <span className="text-slate-600 dark:text-slate-400">Yoga (யோகம்)</span>
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {activeProfile.person_id === '001ME' ? 'விருத்தி (23.17 நாழிகை)' : 'சுகர்மம் (19.45 நாழிகை)'}
                      </span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-300/40 dark:border-white/10">
                      <span className="text-slate-600 dark:text-slate-400">Karana (கரணம்)</span>
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {activeProfile.person_id === '001ME' ? 'விஷ்டி (08.26 நாழிகை)' : 'தைதுலை (12.30 நாழிகை)'}
                      </span>
                    </div>
                    <div className="flex justify-between py-1">
                      <span className="text-slate-600 dark:text-slate-400">Hora (ஹோரை)</span>
                      <span className="font-semibold text-amber-800 dark:text-amber-300">
                        {activeProfile.person_id === '001ME' ? 'சுக்ரன் ஹோரை (Venus Hora)' : 'சந்திர ஹோரை (Moon Hora)'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* SECTION 5: Complete Life History & Life Overview PDF (Gemini & Fable Run Separately) */}
        <ChartLifeHistorySection
          personId={activePersonId}
          profile={activeProfile}
          symbolicLabel={activeSymbolicLabel}
          placements={activeRecord.placements || sampleNatalPlacements}
          enrichment={(activeRecord as any).enrichment}
          expanded={expandLifeHistory}
          onToggleExpand={() => setExpandLifeHistory(!expandLifeHistory)}
          reports={activeLifeHistoryReports}
          isLoadingSavedReports={loadingLifeHistoryPersonId === activePersonId}
          onReportGenerated={(providerId, result) => {
            setLifeHistoryReportsByPerson(prev => ({
              ...prev,
              [activePersonId]: {
                ...(prev[activePersonId] || {}),
                [providerId]: result
              }
            }));
            if (result.success) {
              saveProfileLifeHistory(activePersonId, providerId, result).then(savedReports => {
                setLifeHistoryReportsByPerson(prev => ({
                  ...prev,
                  [activePersonId]: {
                    ...(prev[activePersonId] || {}),
                    ...savedReports
                  }
                }));
              });
            }
          }}
          onFollowUpGenerated={(providerId, turn) => {
            setLifeHistoryReportsByPerson(prev => {
              const personReports = prev[activePersonId] || {};
              const existingReport = personReports[providerId];
              if (!existingReport) return prev;
              const currentFollowUps = Array.isArray(existingReport.followUps) ? existingReport.followUps : [];
              return {
                ...prev,
                [activePersonId]: {
                  ...personReports,
                  [providerId]: {
                    ...existingReport,
                    followUps: [...currentFollowUps, turn]
                  }
                }
              };
            });
            saveProfileLifeHistoryFollowUp(activePersonId, providerId, turn).then(savedReports => {
              setLifeHistoryReportsByPerson(prev => ({
                ...prev,
                [activePersonId]: {
                  ...(prev[activePersonId] || {}),
                  ...savedReports
                }
              }));
            });
          }}
          onReportDeleted={slotId => {
            setLifeHistoryReportsByPerson(prev => {
              const nextPerson = { ...(prev[activePersonId] || {}) };
              delete nextPerson[slotId];
              return { ...prev, [activePersonId]: nextPerson };
            });
            return deleteProfileLifeHistory(activePersonId, slotId).then(updatedReports => {
              setLifeHistoryReportsByPerson(prev => ({
                ...prev,
                [activePersonId]: updatedReports
              }));
            });
          }}
        />

        {/* SECTION 6: Romance Compatibility & Partner Profile (Single Adapter Run + Copy Prompt) */}
        <ChartRomanceCompatibilitySection
          personId={activePersonId}
          profile={activeProfile}
          symbolicLabel={activeSymbolicLabel}
          placements={activeRecord.placements || sampleNatalPlacements}
          enrichment={(activeRecord as any).enrichment}
          expanded={expandRomanceCompatibility}
          onToggleExpand={() => setExpandRomanceCompatibility(!expandRomanceCompatibility)}
          reports={activeRomanceReports}
          isLoadingSavedReports={loadingRomancePersonId === activePersonId}
          defaultProvider={incomingPredictionProvider === 'claude_fable' ? 'claude_fable' : 'gemini_pro'}
          runTriggerCounter={romanceRunTriggerCounter}
          hasSavedReport={activeReportLock.love || Object.values(activeRomanceReports).some(r => r?.success === true)}
          runEnabled={activeRunGate.love && !activeReportLock.love && !Object.values(activeRomanceReports).some(r => r?.success === true)}
          onConsumeRunGate={async () => {
            const snap = await consumeSectionRunGate(activePersonId, 'love');
            setRunGates(snap.gates);
            setReportLocks(snap.locks);
          }}
          onReportGenerated={(slotId, result) => {
            setRomanceReportsByPerson(prev => ({
              ...prev,
              [activePersonId]: {
                ...(prev[activePersonId] || {}),
                [slotId]: result
              }
            }));
            if (result.success) {
              saveProfileRomanceReport(activePersonId, slotId, result).then(savedReports => {
                setRomanceReportsByPerson(prev => ({
                  ...prev,
                  [activePersonId]: {
                    ...(prev[activePersonId] || {}),
                    ...savedReports
                  }
                }));
                refreshRunGateSnapshot();
              });
            }
          }}
          onFollowUpGenerated={(slotId, turn) => {
            setRomanceReportsByPerson(prev => {
              const personReports = prev[activePersonId] || {};
              const existingReport = personReports[slotId];
              if (!existingReport) return prev;
              const currentFollowUps = Array.isArray(existingReport.followUps) ? existingReport.followUps : [];
              return {
                ...prev,
                [activePersonId]: {
                  ...personReports,
                  [slotId]: {
                    ...existingReport,
                    followUps: [...currentFollowUps, turn]
                  }
                }
              };
            });
            saveProfileRomanceFollowUp(activePersonId, slotId, turn).then(savedReports => {
              setRomanceReportsByPerson(prev => ({
                ...prev,
                [activePersonId]: {
                  ...(prev[activePersonId] || {}),
                  ...savedReports
                }
              }));
            });
          }}
          onReportDeleted={slotId => {
            setRomanceReportsByPerson(prev => {
              const nextPerson = { ...(prev[activePersonId] || {}) };
              delete nextPerson[slotId];
              return { ...prev, [activePersonId]: nextPerson };
            });
            return deleteProfileRomanceReport(activePersonId, slotId).then(updatedReports => {
              setRomanceReportsByPerson(prev => ({
                ...prev,
                [activePersonId]: updatedReports
              }));
              refreshRunGateSnapshot();
            });
          }}
        />

        {/* SECTION 7: Career, Earning Peak & Network Intelligence (Single Adapter Run + Copy Prompt) */}
        <ChartCareerIntelligenceSection
          personId={activePersonId}
          profile={activeProfile}
          symbolicLabel={activeSymbolicLabel}
          placements={activeRecord.placements || sampleNatalPlacements}
          enrichment={(activeRecord as any).enrichment}
          expanded={expandCareerIntelligence}
          onToggleExpand={() => setExpandCareerIntelligence(!expandCareerIntelligence)}
          reports={activeCareerReports}
          isLoadingSavedReports={loadingCareerPersonId === activePersonId}
          defaultProvider={incomingPredictionProvider === 'claude_fable' ? 'claude_fable' : 'gemini_pro'}
          runTriggerCounter={careerRunTriggerCounter}
          hasSavedReport={activeReportLock.career || Object.values(activeCareerReports).some(r => r?.success === true)}
          runEnabled={activeRunGate.career && !activeReportLock.career && !Object.values(activeCareerReports).some(r => r?.success === true)}
          onConsumeRunGate={async () => {
            const snap = await consumeSectionRunGate(activePersonId, 'career');
            setRunGates(snap.gates);
            setReportLocks(snap.locks);
          }}
          onReportGenerated={(providerId, result) => {
            setCareerReportsByPerson(prev => ({
              ...prev,
              [activePersonId]: {
                ...(prev[activePersonId] || {}),
                [providerId]: result
              }
            }));
            if (result.success) {
              saveProfileCareerReport(activePersonId, providerId, result).then(savedReports => {
                setCareerReportsByPerson(prev => ({
                  ...prev,
                  [activePersonId]: {
                    ...(prev[activePersonId] || {}),
                    ...savedReports
                  }
                }));
                refreshRunGateSnapshot();
              });
            }
          }}
          onFollowUpGenerated={(providerId, turn) => {
            setCareerReportsByPerson(prev => {
              const personReports = prev[activePersonId] || {};
              const existingReport = personReports[providerId];
              if (!existingReport) return prev;
              const currentFollowUps = Array.isArray(existingReport.followUps) ? existingReport.followUps : [];
              return {
                ...prev,
                [activePersonId]: {
                  ...personReports,
                  [providerId]: {
                    ...existingReport,
                    followUps: [...currentFollowUps, turn]
                  }
                }
              };
            });
            saveProfileCareerFollowUp(activePersonId, providerId, turn).then(savedReports => {
              setCareerReportsByPerson(prev => ({
                ...prev,
                [activePersonId]: {
                  ...(prev[activePersonId] || {}),
                  ...savedReports
                }
              }));
            });
          }}
          onReportDeleted={slotId => {
            setCareerReportsByPerson(prev => {
              const nextPerson = { ...(prev[activePersonId] || {}) };
              delete nextPerson[slotId];
              return { ...prev, [activePersonId]: nextPerson };
            });
            return deleteProfileCareerReport(activePersonId, slotId).then(updatedReports => {
              setCareerReportsByPerson(prev => ({
                ...prev,
                [activePersonId]: updatedReports
              }));
              refreshRunGateSnapshot();
            });
          }}
        />

        {/* SECTION 8: Asset Capability (Expand / Maintain / Shrink — Parashara & KP) */}
        <ChartAssetCapabilitySection
          personId={activePersonId}
          profile={activeProfile}
          symbolicLabel={activeSymbolicLabel}
          placements={activeRecord.placements || sampleNatalPlacements}
          enrichment={(activeRecord as any).enrichment}
          expanded={expandAssetCapability}
          onToggleExpand={() => setExpandAssetCapability(!expandAssetCapability)}
          reports={activeAssetReports}
          isLoadingSavedReports={loadingAssetPersonId === activePersonId}
          defaultProvider={incomingPredictionProvider === 'claude_fable' ? 'claude_fable' : 'gemini_pro'}
          hasSavedReport={activeReportLock.asset || Object.values(activeAssetReports).some(r => r?.success === true)}
          runEnabled={activeRunGate.asset && !activeReportLock.asset && !Object.values(activeAssetReports).some(r => r?.success === true)}
          onConsumeRunGate={async () => {
            const snap = await consumeSectionRunGate(activePersonId, 'asset');
            setRunGates(snap.gates);
            setReportLocks(snap.locks);
          }}
          onReportGenerated={(slotId, result) => {
            setAssetReportsByPerson(prev => ({
              ...prev,
              [activePersonId]: { ...(prev[activePersonId] || {}), [slotId]: result }
            }));
            if (result.success) {
              saveProfileAssetReport(activePersonId, slotId, result).then(saved => {
                setAssetReportsByPerson(prev => ({
                  ...prev,
                  [activePersonId]: { ...(prev[activePersonId] || {}), ...saved }
                }));
                refreshRunGateSnapshot();
              });
            }
          }}
          onFollowUpGenerated={(slotId, turn) => {
            setAssetReportsByPerson(prev => {
              const personMap = prev[activePersonId] || {};
              const existing = personMap[slotId];
              if (!existing) return prev;
              return {
                ...prev,
                [activePersonId]: {
                  ...personMap,
                  [slotId]: { ...existing, followUps: [...(existing.followUps || []), turn] }
                }
              };
            });
            saveProfileAssetFollowUp(activePersonId, slotId, turn).then(saved => {
              setAssetReportsByPerson(prev => ({
                ...prev,
                [activePersonId]: { ...(prev[activePersonId] || {}), ...saved }
              }));
            });
          }}
          onReportDeleted={slotId => {
            setAssetReportsByPerson(prev => {
              const nextMap = { ...(prev[activePersonId] || {}) };
              delete nextMap[slotId];
              return { ...prev, [activePersonId]: nextMap };
            });
            return deleteProfileAssetReport(activePersonId, slotId).then(updated => {
              setAssetReportsByPerson(prev => ({
                ...prev,
                [activePersonId]: updated
              }));
              refreshRunGateSnapshot();
            });
          }}
        />
      </div>
    )}

        {/* TAB: GENERAL QUESTION (DEDICATED 2-STAGE BLIND BLUEPRINT -> REAL-SKY VALIDATION PAGE) */}
        {activeTab === 'general_question' && (
          <GeneralQuestionPage
            appVersion={appVersion}
            personId={activePersonId}
            profile={activeProfile}
            symbolicLabel={activeSymbolicLabel}
            placements={activeRecord.placements || sampleNatalPlacements}
            enrichment={(activeRecord as any).enrichment}
            questions={activeGeneralQuestions}
            isLoadingQuestions={loadingGeneralQuestionsPersonId === activePersonId}
            defaultProvider={incomingPredictionProvider === 'claude_fable' ? 'claude_fable' : 'gemini_pro'}
            onReplaceQuestions={updatedList => {
              setGeneralQuestionsByPerson(prev => ({
                ...prev,
                [activePersonId]: updatedList
              }));
            }}
            onDeleteQuestion={async (questionId, unlockToken) => {
              const updatedList = await deleteProfileGeneralQuestion(activePersonId, questionId, unlockToken);
              setGeneralQuestionsByPerson(prev => ({
                ...prev,
                [activePersonId]: updatedList
              }));
            }}
            onDeleteAllQuestions={async () => {
              const updatedList = await deleteAllProfileGeneralQuestions(activePersonId);
              setGeneralQuestionsByPerson(prev => ({
                ...prev,
                [activePersonId]: updatedList
              }));
            }}
            onNavigateToSettings={() => {
              setActiveTab('settings');
              try {
                window.scrollTo({ top: 0, behavior: 'smooth' });
              } catch {}
            }}
          />
        )}

        {/* TAB 2: MONTHLY VIEW (V2 READ-ONLY TRANSIT & OVERLAYS vs V1 UNTOUCHED) */}
        {activeTab === 'monthly' && appVersion === 'v2' && (
          <V2MonthlyTransitView
            key={`${activePersonId}-monthly-v2`}
            personId={activePersonId}
            symbolicLabel={activeSymbolicLabel}
          />
        )}

        {activeTab === 'monthly' && appVersion === 'v1' && (
          <MonthlyTransitView
            key={`${activePersonId}-grid`}
            personId={activePersonId}
            initialViewMode={monthlySubViewMode}
            onViewModeChange={setMonthlySubViewMode}
            onSelectPerson={handleSelectPerson}
            onNavigateToPredictionStudio={(ctx, prov) => {
              setIncomingPredictionContext(ctx);
              const targetProv = prov || ctx.preferredLlmProvider || 'gemini_pro';
              setIncomingPredictionProvider(targetProv);
              try {
                localStorage.setItem('astro_llm_provider', targetProv);
              } catch {}
              setActiveTab('report');
            }}
          />
        )}

        {/* TAB 2B: V2 DASA BHUKTI PREDICTIONS | V1 PD OVERLAY WINDOW */}
        {activeTab === 'overlay' && appVersion === 'v2' && (
          <V2DasaBhuktiPredictionsView
            key={`${activePersonId}-v2-dasa-bhukti`}
            personId={activePersonId}
            symbolicLabel={activeSymbolicLabel}
          />
        )}

        {activeTab === 'overlay' && appVersion === 'v1' && (
          <PdOverlayPage
            key={`${activePersonId}-overlay`}
            personId={activePersonId}
            profile={activeProfile}
            symbolicLabel={activeSymbolicLabel}
            placements={activeRecord.placements || sampleNatalPlacements}
            initialSelection={overlayInitialSelection}
            onClearInitialSelection={() => setOverlayInitialSelection(null)}
            onOpenAskTransit={sel => {
              setAskTransitInitialSelection(sel);
              setActiveTab('ask_transit');
              try {
                window.scrollTo({ top: 0, behavior: 'smooth' });
              } catch {}
            }}
          />
        )}

        {/* TAB 2C: ASK ABOUT TRANSIT (FOCUSED PD-LEVEL 8-GRAHA HOUSE REPORT) */}
        {activeTab === 'ask_transit' && (
          <AskTransitPage
            key={`${activePersonId}-ask-transit`}
            personId={activePersonId}
            profile={activeProfile}
            symbolicLabel={activeSymbolicLabel}
            placements={activeRecord.placements || sampleNatalPlacements}
            initialSelection={askTransitInitialSelection}
            onClearInitialSelection={() => setAskTransitInitialSelection(null)}
            onOpenOverlay={sel => {
              setOverlayInitialSelection(sel);
              setActiveTab('overlay');
              try {
                window.scrollTo({ top: 0, behavior: 'smooth' });
              } catch {}
            }}
          />
        )}

        {/* === [ADDON: NATAL_V1_START] === */}
        {activeTab === 'natal_v1' && <NatalV1Studio />}
        {/* === [ADDON: NATAL_V1_END] === */}

        {/* TAB 3: DEDICATED PREDICTION STUDIO (MULTI-PERIOD & 1-2 YEAR TIMELINE HORIZONS) */}
        {activeTab === 'report' && (
          <PredictionStudio
            key={`${activePersonId}-prediction-studio`}
            personId={activePersonId}
            incomingContext={incomingPredictionContext}
            incomingProvider={incomingPredictionProvider}
            onClearIncomingContext={() => {
              setIncomingPredictionContext(null);
            }}
          />
        )}

        {/* TAB 5: SETTINGS & PROMPT ARCHITECTURE VERSIONING */}
        {activeTab === 'settings' && (
          <SettingsStudio
            key={`${activePersonId}-settings`}
            activePersonId={activePersonId}
            onNavigateToReport={() => setActiveTab('report')}
          />
        )}
      </main>
      </div>
    </div>
  );
}
