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
  Home,
  Menu,
  X,
  GripVertical,
  RotateCcw,
  Settings,
  BookOpen,
  // === [ADDON: NATAL_V1_START] ===
  Tag,
  Check,
  Edit3,
  // === [ADDON: NATAL_V1_END] ===
  Download,
  Eye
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
import { EventManifestationStudio } from './components/EventManifestationStudio';
import { NatalDashaPromiseView } from './components/NatalDashaPromiseView';
import { VedicHouseContext, LLMProviderId } from './services/llm/types';
// === [ADDON: NATAL_V1_START] ===
import NatalV1Studio from './components/NatalV1Studio';
import {
  fetchSymbolicLabels,
  getCachedSymbolicLabels,
  saveSymbolicLabel
} from './natal_v1/symbolicLabelsClient';
// === [ADDON: NATAL_V1_END] ===
import { downloadChartReportPdf } from './services/chartPdfExport';
import { ChartLifeHistorySection } from './components/ChartLifeHistorySection';
import { downloadLifeHistoryPdf } from './services/lifeHistoryPdfExport';
import {
  buildCompleteLifeHistoryContext,
  LifeHistoryComputedContext,
  LifeHistoryProviderId,
  loadCachedLifeHistoriesMap,
  loadProfileLifeHistories,
  saveProfileLifeHistory,
  StoredLifeHistoryReport
} from './services/lifeHistoryService';
import { NatalDashaAiSynthesisResult } from './services/natalDashaPromptBuilder';
import { DesignMockupsPreview } from './components/DesignMockupsPreview';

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
  const [activeTab, setActiveTab] = useState<'charts' | 'monthly' | 'natal_dasha' | 'natal_v1' | 'report' | 'manifestation' | 'api' | 'settings' | 'design_mockups'>(() => {
    try {
      const saved = typeof window !== 'undefined' ? sessionStorage.getItem('astro_active_tab_v1') : null;
      if (saved === 'charts' || saved === 'monthly' || saved === 'natal_dasha' || saved === 'natal_v1' || saved === 'report' || saved === 'manifestation' || saved === 'api' || saved === 'settings' || saved === 'design_mockups') {
        return saved;
      }
    } catch {}
    return 'charts';
  });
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

  // Per-person Complete Life History LLM reports (Gemini & Fable stored separately & persisted per profile)
  const [lifeHistoryReportsByPerson, setLifeHistoryReportsByPerson] = useState<
    Record<string, Partial<Record<LifeHistoryProviderId, StoredLifeHistoryReport>>>
  >(() => loadCachedLifeHistoriesMap());
  const [loadingLifeHistoryPersonId, setLoadingLifeHistoryPersonId] = useState<string | null>(null);
  const [lifeHistoryContext, setLifeHistoryContext] = useState<LifeHistoryComputedContext | null>(null);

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
  const [isEditingHeaderLabel, setIsEditingHeaderLabel] = useState<boolean>(false);
  const [headerLabelDraft, setHeaderLabelDraft] = useState<string>('');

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
    window.addEventListener('astro-persons-updated', refreshPersonsList);
    window.addEventListener('astro-labels-updated', onLabelsUpdated);
    return () => {
      window.removeEventListener('astro-persons-updated', refreshPersonsList);
      window.removeEventListener('astro-labels-updated', onLabelsUpdated);
    };
  }, []);

  // Load persisted Complete Life History reports from filesystem whenever active profile loads/changes
  useEffect(() => {
    let cancelled = false;
    setLoadingLifeHistoryPersonId(activePersonId);
    loadProfileLifeHistories(activePersonId)
      .then(loadedReports => {
        if (cancelled) return;
        if (loadedReports && Object.keys(loadedReports).length > 0) {
          setLifeHistoryReportsByPerson(prev => ({
            ...prev,
            [activePersonId]: {
              ...(prev[activePersonId] || {}),
              ...loadedReports
            }
          }));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingLifeHistoryPersonId(prev => (prev === activePersonId ? null : prev));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [activePersonId]);

  const activeSymbolicLabel = symbolicLabels[activePersonId] || '';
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

  const resolvedLifeHistoryContext = useMemo(() => {
    if (lifeHistoryContext && lifeHistoryContext.personId === activePersonId) {
      return lifeHistoryContext;
    }
    return buildCompleteLifeHistoryContext({
      personId: activePersonId,
      profile: activeProfile,
      placements: activeRecord.placements || sampleNatalPlacements,
      enrichment: (activeRecord as any).enrichment
    });
  }, [lifeHistoryContext, activePersonId, activeProfile, activeRecord]);

  const getDefaultOverviewProviderScope = (): LifeHistoryProviderId | 'both' => {
    const hasGemini = Boolean(activeLifeHistoryReports.gemini_pro?.success);
    const hasFable = Boolean(activeLifeHistoryReports.claude_fable?.success);
    if (hasGemini && hasFable) return 'both';
    if (hasFable && !hasGemini) return 'claude_fable';
    return 'gemini_pro';
  };

  const handleDownloadOverviewPdf = () => {
    downloadLifeHistoryPdf({
      profile: resolvedLifeHistoryContext.profile,
      symbolicLabel: activeSymbolicLabel,
      placements: resolvedLifeHistoryContext.placements,
      dashaTree: resolvedLifeHistoryContext.dashaTree,
      evaluation: resolvedLifeHistoryContext.evaluation,
      lifetimeEval: resolvedLifeHistoryContext.lifetimeEval,
      providerScope: getDefaultOverviewProviderScope(),
      reports: activeLifeHistoryReports
    });
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans print:bg-white print:text-slate-900">
      {/* Top Header */}
      {/* Top Header */}
      <header className="border-b border-slate-800 bg-slate-900/95 backdrop-blur sticky top-0 z-50 print:hidden">
        <div className="w-full px-4 sm:px-6 lg:px-8 py-3 grid grid-cols-3 items-center gap-2 sm:gap-4">
          {/* Left: Home button + Sacred Emblem (Lord Muruga's Vel Spear & Om) */}
          <div className="flex items-center justify-start gap-2.5 sm:gap-3.5 shrink-0">
            <button
              onClick={() => {
                setActiveTab('charts');
                setSidebarOpen(false);
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-800 text-slate-200 hover:text-white border border-slate-700/60 text-xs font-semibold transition cursor-pointer shadow-sm"
              title="Return to Home (Chart)"
            >
              <Home className="w-4 h-4 text-amber-400" />
              <span>Home</span>
            </button>

            <div className="h-5 w-px bg-slate-800 hidden sm:block" />

            {/* Sacred Emblem: Lord Muruga's Vel Spear + Om (Left-aligned) */}
            <div
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/30 shadow-inner shrink-0"
              title="Lord Muruga's Sacred Vel (Spear)"
            >
              <span className="text-amber-400 font-bold text-base sm:text-lg leading-none">ௐ</span>
              {/* Sacred Vel of Lord Murugan (Spear) */}
              <svg
                viewBox="0 0 24 24"
                className="w-4 h-4 sm:w-5 sm:h-5 text-amber-400 fill-current drop-shadow"
              >
                <path d="M12 2 C10 6 7 9 7 13 C7 15.5 9 17 11 17.5 L11 22 L13 22 L13 17.5 C15 17 17 15.5 17 13 C17 9 14 6 12 2 Z M12 5 C13 7.5 14.5 10 14.5 13 C14.5 14.5 13.5 15.5 12 15.8 C10.5 15.5 9.5 14.5 9.5 13 C9.5 10 11 7.5 12 5 Z" />
              </svg>
            </div>
          </div>

          {/* Center: ONLY Horoscope Engine (Center Aligned) */}
          <div className="flex items-center justify-center text-center mx-auto min-w-0">
            <h1 className="text-xl sm:text-2xl lg:text-3xl font-extrabold tracking-tight text-amber-400 drop-shadow-sm truncate text-center">
              Horoscope Engine
            </h1>
          </div>

          {/* Right: Active Native ID Dropdown + Symbolic Label + Mobile Hamburger */}
          <div className="flex items-center justify-end gap-2 shrink-0">
            {/* === [ADDON: NATAL_V1_START] === */}
            {/* Active Native ID Dropdown with Symbolic Label */}
            <div className="relative flex items-center gap-1.5 bg-slate-950/90 border border-amber-500/50 hover:border-amber-400 rounded-xl px-2.5 py-1.5 transition shadow-inner">
              <User className="w-4 h-4 text-amber-400 shrink-0" />
              <select
                value={activePersonId}
                onChange={(e) => {
                  setIsEditingHeaderLabel(false);
                  handleSelectPerson(e.target.value);
                }}
                className="bg-transparent text-amber-300 font-bold text-xs focus:outline-none cursor-pointer pr-1 max-w-[200px] sm:max-w-[260px]"
                title="Choose person ID (with symbolic label)"
              >
                {availablePersonIds.map(id => {
                  const lbl = symbolicLabels[id];
                  return (
                    <option key={id} value={id} className="bg-slate-900 text-white font-medium">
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
                className="p-1 rounded-md text-slate-400 hover:text-amber-300 hover:bg-slate-800 transition cursor-pointer shrink-0"
                title="Mark or rename symbolic person label (app-only, never sent to LLM)"
              >
                <Tag className="w-3.5 h-3.5" />
              </button>

              {isEditingHeaderLabel && (
                <div className="absolute right-0 top-full mt-2 z-50 w-72 bg-slate-900 border border-amber-500/50 rounded-xl p-3 shadow-2xl space-y-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-amber-300 font-mono">Label for {activePersonId}</span>
                    <span className="text-emerald-400">App UI only</span>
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
                      className="flex-1 min-w-0 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={handleSaveHeaderLabel}
                      className="p-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 cursor-pointer"
                      title="Save symbolic label"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsEditingHeaderLabel(false)}
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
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
              className="lg:hidden p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 cursor-pointer"
              title="Toggle Navigation Menu"
            >
              {sidebarOpen ? <X className="w-5 h-5 text-amber-400" /> : <Menu className="w-5 h-5 text-amber-400" />}
            </button>
          </div>
        </div>
      </header>

      {/* Main Two-Column Layout (Left Navigation Menu + Right Content Workspace) */}
      <div className="flex-1 flex flex-col lg:flex-row w-full min-h-[calc(100vh-57px)] print:block print:min-h-0">
        {/* Left-Hand Side Navigation Sidebar (Draggable & Resizable) */}
        <aside
          style={{ width: typeof window !== 'undefined' && window.innerWidth >= 1024 ? `${sidebarWidth}px` : undefined }}
          className={`flex-shrink-0 bg-slate-900/90 border-r border-slate-800 flex flex-col justify-between z-30 transition-[width] print:hidden ${
            isDragging ? '!transition-none select-none' : ''
          } ${
            sidebarOpen
              ? 'block fixed inset-y-0 left-0 top-[57px] w-72 bg-slate-900 p-4 shadow-2xl overflow-y-auto z-40'
              : 'hidden lg:flex p-4 xl:p-5 overflow-y-auto'
          }`}
        >
          {/* Left Navigation Menu Links */}
          <div className="space-y-1.5">
            <div className="px-2 pb-1 text-[10px] font-bold text-slate-500 uppercase tracking-wider">
              Navigation Menu
            </div>
            {[
              { id: 'charts', label: 'Chart', icon: Compass },
              { id: 'monthly', label: 'Monthly View & Timeline Controls', icon: CalendarDays },
              { id: 'natal_dasha', label: 'Natal Dasha Promise', icon: BookOpen },
              // === [ADDON: NATAL_V1_START] ===
              { id: 'natal_v1', label: 'Natal v1 Studio', icon: Layers },
              // === [ADDON: NATAL_V1_END] ===
              { id: 'report', label: 'Prediction Studio', icon: FileText },
              { id: 'manifestation', label: 'Event Manifestation Studio', icon: Sparkles },
              { id: 'api', label: 'Query Studio', icon: Server },
              { id: 'settings', label: 'Settings', icon: Settings },
              { id: 'design_mockups', label: 'UI Mockups (3D Glass)', icon: Eye },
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
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition text-left cursor-pointer ${
                    isActive
                      ? 'bg-amber-500 text-slate-950 font-bold shadow-lg shadow-amber-500/20'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800/80 border border-transparent hover:border-slate-700/50'
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-slate-950' : 'text-amber-400'}`} />
                  <span className="truncate">{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Bottom Resize & Reset Indicator */}
          <div className="pt-4 mt-6 border-t border-slate-800/60 hidden lg:flex items-center justify-between text-[10px] text-slate-500 select-none">
            <span className="flex items-center gap-1 text-slate-400">
              <GripVertical className="w-3 h-3 text-amber-400/70" />
              <span>Drag edge to resize ({sidebarWidth}px)</span>
            </span>
            <button
              onClick={handleResetSidebarWidth}
              className="hover:text-amber-400 transition cursor-pointer p-1 rounded hover:bg-slate-800 flex items-center gap-1 text-[10px]"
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
          {/* Subtle vertical indicator bar */}
          <div
            className={`w-1 rounded-full transition-all flex flex-col items-center justify-center gap-1 ${
              isDragging
                ? 'h-14 bg-amber-400 shadow-lg shadow-amber-400/50'
                : 'h-8 bg-slate-700/80 group-hover:bg-amber-400/80 group-hover:h-12'
            }`}
          >
            <GripVertical className={`w-2.5 h-2.5 ${isDragging ? 'text-slate-950' : 'text-slate-400 group-hover:text-slate-900'}`} />
          </div>
        </div>

        {/* Mobile backdrop */}
        {sidebarOpen && (
          <div
            onClick={() => setSidebarOpen(false)}
            className="fixed inset-0 bg-black/60 z-30 lg:hidden print:hidden"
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

        {/* TAB 1: D1 & D9 CHARTS VISUALIZER WITH INTEGRATED HOROSCOPE OVERVIEW */}
        {activeTab === 'charts' && (
          <div key={activePersonId} className="space-y-6">
            {/* Quick Section View Controls for South Indian Chart Visualizer */}
            <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-950/80 border border-slate-800/80 px-4 py-2.5 rounded-xl text-xs">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-slate-400 font-semibold flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-amber-400" />
                  <span>Chart Visualizer Sections:</span>
                </span>

                <button
                  onClick={() => setExpandChartGrid(!expandChartGrid)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition cursor-pointer flex items-center gap-1.5 ${
                    expandChartGrid
                      ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 font-bold'
                      : 'bg-slate-900 text-slate-400 hover:text-slate-200 border border-slate-800'
                  }`}
                >
                  <span>2. 4x4 Grid</span>
                  {expandChartGrid ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </button>
                <button
                  onClick={() => setExpandPlacementsTable(!expandPlacementsTable)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition cursor-pointer flex items-center gap-1.5 ${
                    expandPlacementsTable
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold'
                      : 'bg-slate-900 text-slate-400 hover:text-slate-200 border border-slate-800'
                  }`}
                >
                  <span>3. Placements Table</span>
                  {expandPlacementsTable ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </button>
                <button
                  onClick={() => setExpandOverviewHighlights(!expandOverviewHighlights)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition cursor-pointer flex items-center gap-1.5 ${
                    expandOverviewHighlights
                      ? 'bg-purple-500/20 text-purple-300 border border-purple-500/40 font-bold'
                      : 'bg-slate-900 text-slate-400 hover:text-slate-200 border border-slate-800'
                  }`}
                >
                  <span>4. Horoscope Overview</span>
                  {expandOverviewHighlights ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </button>
                <button
                  onClick={() => setExpandLifeHistory(!expandLifeHistory)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition cursor-pointer flex items-center gap-1.5 ${
                    expandLifeHistory
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-bold'
                      : 'bg-slate-900 text-slate-400 hover:text-slate-200 border border-slate-800'
                  }`}
                >
                  <span>5. Life History (AI)</span>
                  {expandLifeHistory ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </button>
              </div>

              <button
                type="button"
                onClick={() => setActiveTab('design_mockups')}
                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-400/50 transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Preview 3D Glass UI Mockups</span>
              </button>
            </div>

            {/* SECTION 1: 1. Chart Selector Ribbon */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-sm p-3 sm:p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
                  <Compass className="w-4 h-4" />
                </div>
                <h3 className="text-sm sm:text-base font-bold text-white tracking-wide">
                  1. Chart Selector
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {/* Chart selector toggle */}
                <div className="flex items-center bg-slate-950 p-1 rounded-lg border border-slate-800">
                  <button
                    onClick={() => setSelectedChart('D1')}
                    className={`px-3 sm:px-4 py-1.5 rounded-md text-xs font-bold transition cursor-pointer ${
                      selectedChart === 'D1'
                        ? 'bg-amber-500 text-slate-950 shadow'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    D1 இராசி (Rashi)
                  </button>
                  <button
                    onClick={() => setSelectedChart('D9')}
                    className={`px-3 sm:px-4 py-1.5 rounded-md text-xs font-bold transition cursor-pointer ${
                      selectedChart === 'D9'
                        ? 'bg-amber-500 text-slate-950 shadow'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    D9 நவாம்சம் (Navamsha)
                  </button>
                </div>

                {/* Download PDF Report Button */}
                <button
                  type="button"
                  onClick={() =>
                    downloadChartReportPdf({
                      profile: activeProfile,
                      symbolicLabel: activeSymbolicLabel,
                      placements: activeRecord.placements || sampleNatalPlacements
                    })
                  }
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition cursor-pointer shadow-sm"
                  title="Download A4 PDF Report (1. Overview & Native Profile -> 2. D1 & D9 Charts -> 3. 11-Body Placements)"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download PDF</span>
                </button>
              </div>
            </div>

            {/* SECTION 2: The South Indian 4x4 Grid */}
            <div className="w-full bg-slate-900/90 border border-slate-800 rounded-2xl overflow-hidden shadow-2xl transition-all">
                <div
                  onClick={() => setExpandChartGrid(!expandChartGrid)}
                  className="p-3.5 sm:p-4 flex items-center justify-between cursor-pointer hover:bg-slate-800/40 border-b border-slate-800 select-none"
                >
                  <div className="flex items-center gap-2">
                    <Compass className="w-4 h-4 text-cyan-400" />
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-200">
                      2. South Indian 4x4 Layout ({selectedChart} - {selectedChart === 'D1' ? 'Rashi' : 'Navamsha'})
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    {expandChartGrid && (
                      <div className="hidden sm:flex items-center gap-3 text-xs">
                        <span className="flex items-center gap-1.5 text-cyan-400">
                          <span className="w-2.5 h-2.5 rounded-full bg-cyan-500/20 border border-cyan-400" />
                          Lagna (House 1)
                        </span>
                        <span className="flex items-center gap-1.5 text-amber-400">
                          <span className="w-2.5 h-2.5 rounded-full bg-amber-500/20 border border-amber-400" />
                          (வ / R) Retrograde
                        </span>
                      </div>
                    )}
                    <button
                      className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition cursor-pointer"
                      title={expandChartGrid ? "Minimize 4x4 Chart" : "Expand 4x4 Chart"}
                    >
                      {expandChartGrid ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {expandChartGrid && (
                  <div className="p-4 sm:p-5">
                    {/* 4x4 Table / Grid */}
                    <div className="grid grid-cols-4 grid-rows-4 gap-2 aspect-square max-w-lg mx-auto bg-slate-950 p-2 rounded-xl border border-slate-800">
                  {[0, 1, 2, 3].map(rowIdx =>
                    [0, 1, 2, 3].map(colIdx => {
                      // Center 2x2 cells
                      if ((rowIdx === 1 || rowIdx === 2) && (colIdx === 1 || colIdx === 2)) {
                        if (rowIdx === 1 && colIdx === 1) {
                          return (
                            <div
                              key={`${rowIdx}-${colIdx}`}
                              className="col-span-2 row-span-2 bg-slate-900/60 border border-slate-800/80 rounded-lg flex flex-col items-center justify-center p-4 text-center shadow-inner"
                            >
                              <div className="text-emerald-400 font-extrabold text-xs uppercase tracking-wider mb-0.5">
                                ஓம் முருகா
                              </div>
                              <div className="text-amber-400 font-bold text-lg mb-1">
                                {selectedChart === 'D1' ? 'இராசி கட்டம்' : 'நவாம்ச சக்கரம்'}
                              </div>
                              <div className="text-xs font-semibold text-slate-300">
                                {selectedChart === 'D1' ? 'D1 - Rashi Koota Medai' : 'D9 - Navamsha Kundali'}
                              </div>
                              {/* === [ADDON: NATAL_V1_START] === */}
                              <div className="mt-1.5 px-2 py-0.5 rounded bg-slate-950/80 border border-amber-500/30 text-[11px] font-mono text-amber-300 max-w-full truncate">
                                {activeSymbolicLabel ? `${activePersonId} · ${activeSymbolicLabel}` : activePersonId}
                              </div>
                              {/* === [ADDON: NATAL_V1_END] === */}
                              <div className="text-[11px] text-slate-500 mt-1.5 font-mono">
                                Lagna = House 1 &bull; Clockwise 1-12
                              </div>
                            </div>
                          );
                        }
                        return null; // Handled by col-span-2 row-span-2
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
                          className={`relative border rounded-lg p-2 flex flex-col justify-between transition-all ${
                            isLagnaCell
                              ? 'border-cyan-500/60 bg-cyan-950/20 ring-1 ring-cyan-500/30'
                              : occupants.length > 0
                              ? 'border-slate-700 bg-slate-900/80 hover:border-slate-600'
                              : 'border-slate-800/80 bg-slate-950/40 hover:bg-slate-900/30'
                          }`}
                        >
                          {/* Header: Tamil Sign & Calculated House */}
                          <div className="flex items-start justify-between gap-1 leading-none">
                            <span className="text-[11px] font-semibold text-slate-400">
                              {cellDef.tamilName}
                            </span>
                            <span
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                isLagnaCell
                                  ? 'bg-cyan-500 text-slate-950'
                                  : 'bg-slate-800 text-slate-300'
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
                                className={`text-[11px] font-bold px-1 py-0.5 rounded flex items-center justify-between ${
                                  occ.body_name === 'Lagna'
                                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                                    : 'bg-slate-800/80 text-amber-300 border border-slate-700'
                                }`}
                              >
                                <span>{occ.body_name}</span>
                                {occ.is_retrograde && (
                                  <span className="text-[9px] text-rose-400 font-extrabold" title="Retrograde (வக்ரம்)">
                                    (வ/R)
                                  </span>
                                )}
                              </div>
                            ))}
                            {occupants.length === 0 && (
                              <div className="text-[10px] text-slate-600 italic text-center py-2">
                                Empty
                              </div>
                            )}
                          </div>

                          {/* Footer: English abbreviation */}
                          <div className="text-[9px] text-slate-500 truncate">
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

            {/* SECTION 3: Placements Detailed Table (Displayed cleanly below Section 2) */}
            <div className="w-full bg-slate-900/90 border border-slate-800 rounded-2xl overflow-hidden shadow-2xl transition-all">
            <div
              onClick={() => setExpandPlacementsTable(!expandPlacementsTable)}
              className="p-3.5 sm:p-4 flex items-center justify-between cursor-pointer hover:bg-slate-800/40 border-b border-slate-800 select-none"
            >
              <div className="flex items-center gap-2">
                <Table className="w-4 h-4 text-amber-400" />
                <h4 className="text-sm font-bold text-white">
                  3. {selectedChart} Placements Detail (natal_placement_detail)
                </h4>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs bg-slate-800 px-2 py-0.5 rounded text-slate-300">
                  {currentChartPlacements.length} Bodies
                </span>
                <button
                  className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition cursor-pointer"
                  title={expandPlacementsTable ? "Minimize Table" : "Expand Table"}
                >
                  {expandPlacementsTable ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {expandPlacementsTable && (
              <div className="p-4 sm:p-5 space-y-4">

                <div className="overflow-x-auto max-h-[460px] overflow-y-auto border border-slate-800 rounded-xl">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-800/80 text-slate-300 sticky top-0 uppercase text-[10px] tracking-wider">
                      <tr>
                        <th className="py-2.5 px-3">Body Name</th>
                        <th className="py-2.5 px-3">Sign (Rashi)</th>
                        <th className="py-2.5 px-3 text-center">House</th>
                        {selectedChart === 'D1' && (
                          <>
                            <th className="py-2.5 px-3">Star &amp; Pada</th>
                            <th className="py-2.5 px-3">Sputa</th>
                          </>
                        )}
                        <th className="py-2.5 px-3 text-center">Retro</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800 text-slate-300">
                      {currentChartPlacements
                        .sort((a, b) => a.house_number - b.house_number)
                        .map(p => (
                          <tr key={p.body_name} className="hover:bg-slate-800/40">
                            <td className="py-2 px-3 font-semibold text-white flex items-center gap-1.5">
                              {p.body_name}
                              {p.body_name === 'Lagna' && (
                                <span className="text-[9px] px-1 bg-cyan-500/20 text-cyan-400 rounded">
                                  Asc
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-3 text-slate-300">{p.rashi_name}</td>
                            <td className="py-2 px-3 text-center font-bold text-amber-400">
                              H{p.house_number}
                            </td>
                            {selectedChart === 'D1' && (
                              <>
                                <td className="py-2 px-3 text-slate-300">
                                  {p.nakshatra_name ? (
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span>{p.nakshatra_name}</span>
                                      {getStarLordShort(p.nakshatra_name) && (
                                        <span className="px-1 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-500/10 text-amber-300 border border-amber-500/20">
                                          ({getStarLordShort(p.nakshatra_name)})
                                        </span>
                                      )}
                                      {p.pada && <span className="text-slate-400 text-xs font-mono">P{p.pada}</span>}
                                    </div>
                                  ) : (
                                    '-'
                                  )}
                                </td>
                                <td className="py-2 px-3 font-mono text-cyan-400">
                                  {p.degree_sputa || '-'}
                                </td>
                              </>
                            )}
                            <td className="py-2 px-3 text-center">
                              {p.is_retrograde ? (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-500/10 text-rose-400 border border-rose-500/20">
                                  Yes
                                </span>
                              ) : (
                                <span className="text-slate-600">-</span>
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
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl overflow-hidden shadow-2xl transition-all">
          <div
            onClick={() => setExpandOverviewHighlights(!expandOverviewHighlights)}
            className="p-3.5 sm:p-4 flex items-center justify-between cursor-pointer hover:bg-slate-800/40 border-b border-slate-800 select-none"
          >
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-400" />
              <h4 className="text-sm font-bold text-white">4. Horoscope Overview &amp; Native Profile Highlights</h4>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5" onClick={e => e.stopPropagation()}>
                <button
                  type="button"
                  onClick={handleDownloadOverviewPdf}
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-bold transition cursor-pointer"
                  title="Download Complete Overview PDF (Profile, Charts, Placements, Lifeline & AI Life History)"
                >
                  <Download className="w-3 h-3" />
                  <span>Download Overview PDF</span>
                </button>
              </div>
              <span className="text-xs bg-slate-800 px-2 py-0.5 rounded text-amber-300 font-mono font-semibold">
                {/* === [ADDON: NATAL_V1_START] === */}
                {activeSymbolicLabel ? `${activeSymbolicLabel} (${activeProfile.person_id})` : `${activeProfile.person_name} (${activeProfile.person_id})`}
                {/* === [ADDON: NATAL_V1_END] === */}
              </span>
              <button
                className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition cursor-pointer"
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
                <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 space-y-4">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                    <div className="flex items-center gap-2 text-sm font-semibold text-white">
                      <Database className="w-4 h-4 text-amber-400" />
                      person_master
                    </div>
                    <span className="text-xs font-mono text-amber-300 font-bold bg-slate-800 px-2 py-0.5 rounded border border-amber-500/30">
                      ID: {activeProfile.person_id}
                    </span>
                  </div>
                  <div className="space-y-2.5 text-xs">
                    <div className="flex justify-between items-center py-1 border-b border-slate-800/50 gap-2">
                      <span className="text-slate-400">Symbolic Label / Name</span>
                      {/* === [ADDON: NATAL_V1_START] === */}
                      <button
                        type="button"
                        onClick={() => {
                          setHeaderLabelDraft(activeSymbolicLabel);
                          setIsEditingHeaderLabel(true);
                        }}
                        className="inline-flex items-center gap-1 font-semibold text-slate-200 hover:text-amber-300 cursor-pointer transition"
                        title="Click to set or rename symbolic label"
                      >
                        <span>{activeSymbolicLabel || activeProfile.person_name}</span>
                        <Edit3 className="w-3 h-3 text-amber-400" />
                      </button>
                      {/* === [ADDON: NATAL_V1_END] === */}
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-800/50">
                      <span className="text-slate-400">Calculated Age</span>
                      {/* === [ADDON: NATAL_V1_START] === */}
                      <span className="font-semibold text-slate-200">
                        {activeProfile.age != null ? `${activeProfile.age} yrs` : 'Redacted (PII-Free)'}
                      </span>
                      {/* === [ADDON: NATAL_V1_END] === */}
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-800/50">
                      <span className="text-slate-400">Birth Lagna</span>
                      <span className="font-semibold text-cyan-400">{activeProfile.birth_lagna}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-800/50">
                      <span className="text-slate-400">Birth Rashi</span>
                      <span className="font-semibold text-rose-400">{activeProfile.birth_rashi}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-800/50">
                      <span className="text-slate-400">Birth Star &amp; Pada</span>
                      <span className="font-semibold text-emerald-400">
                        {activeProfile.birth_star} (Pada {activeProfile.birth_star_pada})
                      </span>
                    </div>
                    <div className="flex justify-between py-1">
                      <span className="text-slate-400">Starting Dasha Lord</span>
                      <span className="font-semibold text-purple-400">{activeProfile.starting_dasha_lord}</span>
                    </div>
                  </div>
                </div>

                {/* Card 2: Dasha Balance Info */}
                <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 space-y-4">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                    <div className="flex items-center gap-2 text-sm font-semibold text-white">
                      <Calendar className="w-4 h-4 text-purple-400" />
                      Dasha Balance (ஆதியில் வந்த இருப்பு)
                    </div>
                    <span className="text-xs font-mono text-purple-400 bg-purple-500/10 px-2 py-0.5 rounded border border-purple-500/20">
                      Birth Balance
                    </span>
                  </div>
                  <div className="bg-slate-950 p-3 rounded-lg border border-slate-800 text-xs text-slate-300 font-mono">
                    {activeProfile.dasha_balance_text || `${activeProfile.dasha_balance_years}y ${activeProfile.dasha_balance_months}m ${activeProfile.dasha_balance_days}d`}
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="bg-slate-800/60 p-2 rounded-lg">
                      <div className="text-lg font-bold text-amber-400">{activeProfile.dasha_balance_years}</div>
                      <div className="text-[11px] text-slate-400">Years</div>
                    </div>
                    <div className="bg-slate-800/60 p-2 rounded-lg">
                      <div className="text-lg font-bold text-amber-400">{activeProfile.dasha_balance_months}</div>
                      <div className="text-[11px] text-slate-400">Months</div>
                    </div>
                    <div className="bg-slate-800/60 p-2 rounded-lg">
                      <div className="text-lg font-bold text-amber-400">{activeProfile.dasha_balance_days}</div>
                      <div className="text-[11px] text-slate-400">Days</div>
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-tight">
                    Balance remaining at birth for starting lord {activeProfile.starting_dasha_lord}.
                  </p>
                </div>

                {/* Card 3: Panchanga Details */}
                <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 space-y-4">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                    <div className="flex items-center gap-2 text-sm font-semibold text-white">
                      <Compass className="w-4 h-4 text-cyan-400" />
                      Panchanga (பஞ்சாங்கம்)
                    </div>
                    <span className="text-xs font-mono text-slate-400 bg-slate-800 px-2 py-0.5 rounded">
                      Birth Panchanga
                    </span>
                  </div>
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between py-1 border-b border-slate-800/50">
                      <span className="text-slate-400">Tithi (திதி)</span>
                      <span className="font-semibold text-slate-200">
                        {activeProfile.person_id === '001ME' ? 'கிருஷ்ணபட்ச தசமி (36.54 நாழிகை)' : 'கிருஷ்ணபட்ச பஞ்சமி (28.12 நாழிகை)'}
                      </span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-800/50">
                      <span className="text-slate-400">Yoga (யோகம்)</span>
                      <span className="font-semibold text-slate-200">
                        {activeProfile.person_id === '001ME' ? 'விருத்தி (23.17 நாழிகை)' : 'சுகர்மம் (19.45 நாழிகை)'}
                      </span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-800/50">
                      <span className="text-slate-400">Karana (கரணம்)</span>
                      <span className="font-semibold text-slate-200">
                        {activeProfile.person_id === '001ME' ? 'விஷ்டி (08.26 நாழிகை)' : 'தைதுலை (12.30 நாழிகை)'}
                      </span>
                    </div>
                    <div className="flex justify-between py-1">
                      <span className="text-slate-400">Hora (ஹோரை)</span>
                      <span className="font-semibold text-amber-400">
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
          onContextReady={ctx => setLifeHistoryContext(ctx)}
        />
      </div>
    )}

        {/* TAB 2: MONTHLY VIEW (D1 DUAL-LAYER TRANSIT & RAYCASTER MATRIX) */}
        {activeTab === 'monthly' && (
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

        {/* TAB 2B: DEDICATED NATAL DASHA–BHUKTI PROMISE STUDIO (PURE NATAL, ZERO TRANSITS) */}
        {activeTab === 'natal_dasha' && (
          <NatalDashaPromiseView
            key={`${activePersonId}-natal-dasha`}
            personId={activePersonId}
            onSelectPerson={handleSelectPerson}
            defaultProvider={incomingPredictionProvider}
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

        {/* TAB 4: DEDICATED EVENT MANIFESTATION STUDIO & ADAPTIVE PROMPT COMPILER */}
        {activeTab === 'manifestation' && (
          <EventManifestationStudio
            key={`${activePersonId}-manifestation-studio`}
            personId={activePersonId}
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

        {/* TAB 6: UI MOCKUP PROTOTYPE VIEWER (TEMPORARY PREVIEW BEFORE APPLYING) */}
        {activeTab === 'design_mockups' && (
          <DesignMockupsPreview
            activePersonId={activePersonId}
            activeSymbolicLabel={activeSymbolicLabel}
            placements={activeRecord.placements || sampleNatalPlacements}
            onBackToCharts={() => setActiveTab('charts')}
          />
        )}
      </main>
      </div>
    </div>
  );
}
