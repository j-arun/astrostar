import React, { useState, useMemo, useEffect } from 'react';
import {
  CalendarDays,
  LayoutGrid,
  Sparkles,
  Eye,
  Layers,
  Compass,
  Info,
  X,
  Target,
  ArrowRight,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Calendar as CalendarIcon,
  Clock,
  Zap,
  Sliders,
  ChevronDown,
  ChevronUp,
  Check,
  Bot,
  Volume2,
  Mic,
  GripVertical,
  Move,
  Download,
  AlertCircle,
  Key,
  Cpu,
  Activity
} from 'lucide-react';
import { testGeminiConnection } from '../services/apiHealthService';
import { getPreferredGeminiModel } from '../services/llm/geminiModels';
import { samplePersonMaster, sampleNatalPlacements } from '../data/horoscopeData';
import { ingestedPersonsRegistry, ALL_DASHA_TIMELINE } from '../data/apiService';
import storedPersonsData from '../data/stored_persons.json';
import {
  getGrahaTransitPosition,
  RASHI_LIST_META,
  calculateMonthlyMoonSpans,
  MonthlyMoonSpan,
  getNakshatraAndPadaFromLongitude,
  NAKSHATRAS,
  getMoonPhaseForDate,
  toCanonicalNakshatraName,
  getNakshatraLordByName,
  calculateSittingGrahasInHouseTimeline,
  HouseNatalStarTarget,
  getMoonNakshatrasForIstDay,
  MoonNakshatraSpanIST,
  formatUtcMsToIst,
  getMoonPadaSpanAtUtcMs,
  getMoonNakshatraSpanAtUtcMs,
  getMoonNakshatraFourPadasAtUtcMs,
  getMoonPadasForIstDay,
  MoonPadaSpanIST
} from '../data/transitEphemeris';
import { getVimshottariDashaForDate, DynamicDashaHierarchy } from '../data/dashaCalculator';
import { AstroRule, DEFAULT_RULES, evaluateHouseActivations, HouseActivationResult, calculateDashaDeliveryFactor, DashaDeliveryReport } from '../data/ruleEngine';
import {
  calculateTaraBala,
  calculateChandraBala,
  computeSarvashtakavarga,
  generateDashaLordDossier,
  BHAVA_KARAKAS_METADATA
} from '../data/parasharaCalculations';
import { AudioVoiceInspector } from './AudioVoiceInspector';
import { EventManufacturingEngine } from './EventManufacturingEngine';
import { LocalBatchSchedulerModal } from './LocalBatchSchedulerModal';
import { OriginalSourcePromptModal } from './OriginalSourcePromptModal';
import { OriginalSourceDomain, LLMProviderId, LLM_PROVIDERS, VedicHouseContext, EventManufacturingSupersetPayload } from '../services/llm/types';
import { apply001MEEnrichments } from '../data/vargaAndStrengthData';
import { toCleanEnglishSign, toCleanEnglishPlanet } from '../services/llm/adapters';
import { analyzeVedicWindowEvents } from '../services/vedicEventsEngine';
import { buildEventManufacturingSnapshot } from '../services/eventManufacturingBuilder';

export function getSignIndexFromName(signName: string, fallback = 9): number {
  if (!signName) return fallback;
  const s = signName.toLowerCase();
  const signKeys = [
    'mesham', 'rishab', 'mithun', 'katak', 'simha', 'kanni',
    'thula', 'vrisch', 'dhanu', 'makar', 'kumbh', 'meen'
  ];
  for (let i = 0; i < signKeys.length; i++) {
    if (s.includes(signKeys[i])) return i + 1;
  }
  const engKeys = [
    'aries', 'taurus', 'gemini', 'cancer', 'leo', 'virgo',
    'libra', 'scorpio', 'sagittarius', 'capricorn', 'aquarius', 'pisces'
  ];
  for (let i = 0; i < engKeys.length; i++) {
    if (s.includes(engKeys[i])) return i + 1;
  }
  return fallback;
}

/**
 * Maps a Planet / Lord to its traditional sign indices (1 = Aries .. 12 = Pisces)
 */
export function getLordOwnedSigns(lordName: string): number[] {
  const norm = lordName.toLowerCase();
  if (norm.includes('sun') || norm.includes('surya')) return [5]; // Leo
  if (norm.includes('moon') || norm.includes('chandra')) return [4]; // Cancer
  if (norm.includes('mars') || norm.includes('sevvai')) return [1, 8]; // Aries, Scorpio
  if (norm.includes('mercury') || norm.includes('budha')) return [3, 6]; // Gemini, Virgo
  if (norm.includes('jupiter') || norm.includes('guru')) return [9, 12]; // Sagittarius, Pisces
  if (norm.includes('venus') || norm.includes('sukra')) return [2, 7]; // Taurus, Libra
  if (norm.includes('saturn') || norm.includes('sani')) return [10, 11]; // Capricorn, Aquarius
  if (norm.includes('rahu')) return [11]; // Co-rules Aquarius
  if (norm.includes('ketu')) return [8]; // Co-rules Scorpio
  return [];
}

/**
 * Maps a Planet / Nakshatra Lord name to its 2-letter uppercase code (SU, MO, MA, ME, JU, VE, SA, RA, KE)
 */
export function getTwoLetterLordCode(lordOrPlanet?: string): string {
  if (!lordOrPlanet) return '';
  const norm = lordOrPlanet.toLowerCase();
  if (norm.includes('sun') || norm.includes('surya')) return 'SU';
  if (norm.includes('moon') || norm.includes('chandra')) return 'MO';
  if (norm.includes('mars') || norm.includes('sevvai') || norm.includes('mangal')) return 'MA';
  if (norm.includes('mercury') || norm.includes('budha')) return 'ME';
  if (norm.includes('jupiter') || norm.includes('guru') || norm.includes('brihaspati')) return 'JU';
  if (norm.includes('venus') || norm.includes('sukra') || norm.includes('shukra')) return 'VE';
  if (norm.includes('saturn') || norm.includes('sani') || norm.includes('shani')) return 'SA';
  if (norm.includes('rahu')) return 'RA';
  if (norm.includes('ketu')) return 'KE';
  return lordOrPlanet.trim().slice(0, 2).toUpperCase();
}

/**
 * 12 Signs Metadata with Fixed South Indian Grid Coordinates & Zodiac Iconography
 */
export interface ZodiacSignMeta {
  index: number; // 1 = Aries .. 12 = Pisces
  eng: string;
  tamil: string;
  lord: string;
  r: number; // Row in 4x4 grid (0..3)
  c: number; // Col in 4x4 grid (0..3)
  icon: string; // Astrological Archetype Emoji/Icon
  symbol: string; // Astronomical Symbol
}

export const SOUTH_INDIAN_SIGNS: ZodiacSignMeta[] = [
  // Row 0 (Top)
  { index: 12, eng: 'Meenam (Pisces)', tamil: 'மீனம்', lord: 'Jupiter (Guru)', r: 0, c: 0, icon: '🐟', symbol: '♓' },
  { index: 1, eng: 'Mesham (Aries)', tamil: 'மேஷம்', lord: 'Mars (Sevvai)', r: 0, c: 1, icon: '🐏', symbol: '♈' },
  { index: 2, eng: 'Rishabam (Taurus)', tamil: 'ரிஷபம்', lord: 'Venus (Sukra)', r: 0, c: 2, icon: '🐂', symbol: '♉' },
  { index: 3, eng: 'Mithunam (Gemini)', tamil: 'மிதுனம்', lord: 'Mercury (Budha)', r: 0, c: 3, icon: '👥', symbol: '♊' },

  // Row 1
  { index: 11, eng: 'Kumbam (Aquarius)', tamil: 'கும்பம்', lord: 'Saturn (Sani)', r: 1, c: 0, icon: '🏺', symbol: '♒' },
  { index: 4, eng: 'Katakam (Cancer)', tamil: 'கடகம்', lord: 'Moon (Chandra)', r: 1, c: 3, icon: '🦀', symbol: '♋' },

  // Row 2
  { index: 10, eng: 'Makaram (Capricorn)', tamil: 'மகரம்', lord: 'Saturn (Sani)', r: 2, c: 0, icon: '🐐', symbol: '♑' },
  { index: 5, eng: 'Simham (Leo)', tamil: 'சிம்மம்', lord: 'Sun (Surya)', r: 2, c: 3, icon: '🦁', symbol: '♌' },

  // Row 3 (Bottom)
  { index: 9, eng: 'Dhanus (Sagittarius)', tamil: 'தனுசு', lord: 'Jupiter (Guru)', r: 3, c: 0, icon: '🏹', symbol: '♐' },
  { index: 8, eng: 'Vrischigam (Scorpio)', tamil: 'விருச்சிகம்', lord: 'Mars (Sevvai)', r: 3, c: 1, icon: '🦂', symbol: '♏' },
  { index: 7, eng: 'Thulaam (Libra)', tamil: 'துலாம்', lord: 'Venus (Sukra)', r: 3, c: 2, icon: '⚖️', symbol: '♎' },
  { index: 6, eng: 'Kanni (Virgo)', tamil: 'கன்னி', lord: 'Mercury (Budha)', r: 3, c: 3, icon: '🌾', symbol: '♍' },
];

export const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

/**
 * Standard Vedic Planet Symbols & Short Codes
 */
export const PLANET_ICONS: Record<string, { symbol: string; short: string; color: string }> = {
  Sun: { symbol: '☉', short: 'Su', color: 'text-amber-700 dark:text-amber-400' },
  Moon: { symbol: '☽', short: 'Mo', color: 'text-sky-700 dark:text-sky-300' },
  Mars: { symbol: '♂', short: 'Ma', color: 'text-rose-700 dark:text-rose-400' },
  Mercury: { symbol: '☿', short: 'Me', color: 'text-emerald-700 dark:text-emerald-400' },
  Jupiter: { symbol: '♃', short: 'Ju', color: 'text-yellow-700 dark:text-yellow-300' },
  Venus: { symbol: '♀', short: 'Ve', color: 'text-pink-700 dark:text-pink-300' },
  Saturn: { symbol: '♄', short: 'Sa', color: 'text-indigo-700 dark:text-indigo-400' },
  Rahu: { symbol: '☊', short: 'Ra', color: 'text-purple-700 dark:text-purple-400' },
  Ketu: { symbol: '☋', short: 'Ke', color: 'text-violet-700 dark:text-violet-400' },
  Lagna: { symbol: 'Asc', short: 'Lag', color: 'text-cyan-700 dark:text-cyan-300' },
};

/**
 * Classical Vedic Graha Drishti (Aspect Rules)
 */
export function calculateGrahaDrishti(
  sourceSignIndex: number,
  planetKey: string
): { targetSignIndex: number; aspectType: string; aspectDegree: number }[] {
  const aspects: { targetSignIndex: number; aspectType: string; aspectDegree: number }[] = [];

  const addAspect = (houseOffset: number, label: string) => {
    const targetIdx = ((sourceSignIndex - 1 + (houseOffset - 1)) % 12) + 1;
    aspects.push({
      targetSignIndex: targetIdx,
      aspectType: label,
      aspectDegree: houseOffset === 1 ? 0 : (houseOffset - 1) * 30
    });
  };

  // Base 1st house (self-occupation)
  addAspect(1, 'Occupation (1st)');

  // All Grahas have 7th house full aspect
  addAspect(7, 'Full 7th Drishti');

  const p = planetKey.toLowerCase();
  if (p.includes('saturn') || p.includes('sani') || p.includes('sa')) {
    addAspect(3, 'Special 3rd Drishti');
    addAspect(10, 'Special 10th Drishti');
  } else if (p.includes('mars') || p.includes('sevvai') || p.includes('ma')) {
    addAspect(4, 'Special 4th Drishti');
    addAspect(8, 'Special 8th Drishti');
  } else if (p.includes('jupiter') || p.includes('guru') || p.includes('ju')) {
    addAspect(5, 'Special 5th Drishti');
    addAspect(9, 'Special 9th Drishti');
  } else if (p.includes('rahu') || p.includes('ketu') || p.includes('ra') || p.includes('ke')) {
    addAspect(5, 'Trine 5th Drishti');
    addAspect(9, 'Trine 9th Drishti');
  }

  return aspects;
}

const formatShortIso = (isoStr: string, refYear: number) => {
  const parts = isoStr.split('-');
  if (parts.length !== 3) return isoStr;
  const y = Number(parts[0]);
  const m = Number(parts[1]) - 1;
  const d = Number(parts[2]);
  const mon = MONTH_NAMES[m]?.slice(0, 3) || parts[1];
  return y !== refYear ? `${mon} ${d}, '${String(y).slice(-2)}` : `${mon} ${d}`;
};

const formatDateRangeCompact = (startIso: string, endIso: string, refYear: number) => {
  if (startIso === endIso) return formatShortIso(startIso, refYear);
  return `${formatShortIso(startIso, refYear)} – ${formatShortIso(endIso, refYear)}`;
};

const LunarPhaseGlyph: React.FC<{ phase: 'Waxing' | 'Waning'; size?: number; animated?: boolean }> = ({
  phase,
  size = 15,
  animated = true
}) => {
  const isWaxing = phase === 'Waxing';
  return (
    <span
      className={`inline-flex items-center justify-center relative shrink-0 ${
        animated ? (isWaxing ? 'moon-waxing-halo' : 'moon-waning-halo') : ''
      }`}
      title={isWaxing ? 'Waxing Moon (Shukla Paksha)' : 'Waning Moon (Krishna Paksha)'}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        aria-hidden="true"
        style={
          isWaxing
            ? { filter: 'drop-shadow(0 0 2.5px rgba(255, 255, 255, 0.85))' }
            : { filter: 'drop-shadow(0 1px 1.5px rgba(0, 0, 0, 0.45))' }
        }
      >
        {isWaxing ? (
          <circle
            cx="12"
            cy="12"
            r="9"
            fill="#ffffff"
            stroke="#64748b"
            strokeWidth="1.35"
          />
        ) : (
          <g transform="rotate(-28 12 12)">
            <circle
              cx="12"
              cy="12"
              r="9"
              fill="#000000"
              stroke="#71717a"
              strokeWidth="1.35"
            />
            <path
              d="M12 3a9 9 0 0 0 0 18 6.4 9 0 0 1 0-18z"
              fill="#52525b"
              opacity="0.45"
            />
          </g>
        )}
      </svg>
    </span>
  );
};

export interface MonthlyTransitViewProps {
  personId?: string;
  initialViewMode?: 'grid' | 'report';
  onViewModeChange?: (mode: 'grid' | 'report') => void;
  onSelectPerson?: (newPersonId: string) => void;
  onNavigateToPredictionStudio?: (context: VedicHouseContext, provider?: LLMProviderId) => void;
}

export const MonthlyTransitView: React.FC<MonthlyTransitViewProps> = ({
  personId = '001ME',
  initialViewMode = 'grid',
  onViewModeChange,
  onSelectPerson,
  onNavigateToPredictionStudio
}) => {
  // Current real-world date reference
  const realNow = useMemo(() => new Date(), []);

  // View Mode: 'grid' (4x4 matrix) or 'report' (dedicated fitting in-app report)
  const [viewMode, setViewModeState] = useState<'grid' | 'report'>(initialViewMode);

  const setViewMode = (nextMode: 'grid' | 'report') => {
    setViewModeState(nextMode);
    if (onViewModeChange) onViewModeChange(nextMode);
  };

  useEffect(() => {
    if (initialViewMode === 'grid' || initialViewMode === 'report') {
      setViewModeState(initialViewMode);
    }
  }, [initialViewMode]);

  // Selected Year & Month & Live Day state (Defaults to real-world today)
  const [selectedYear, setSelectedYear] = useState<number>(realNow.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<number>(realNow.getMonth()); // 0-11
  const [selectedDay, setSelectedDay] = useState<number>(() => realNow.getDate());

  // House-Click-Only 3D Bubble State & Moon Schedule Modal State
  const [selectedHouseBubble, setSelectedHouseBubble] = useState<number | null>(null);
  const [showMoonScheduleModal, setShowMoonScheduleModal] = useState<boolean>(false);
  const [moonScheduleFilter, setMoonScheduleFilter] = useState<'all' | 'next' | 'past'>('all');
  const [liveNowMs, setLiveNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!showMoonScheduleModal) return;
    setLiveNowMs(Date.now());
    const timer = window.setInterval(() => {
      setLiveNowMs(Date.now());
    }, 30000);
    return () => window.clearInterval(timer);
  }, [showMoonScheduleModal]);

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setSelectedHouseBubble(null);
        setShowMoonScheduleModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Active selected planet for Raycasting
  const [activeRaycast, setActiveRaycast] = useState<{
    id: string;
    name: string;
    sourceSignIndex: number;
    sourceSignName: string;
    layer: 'natal' | 'transit';
    aspectTargets: { targetSignIndex: number; aspectType: string; aspectDegree: number }[];
  } | null>(null);

  // Dynamically resolve active person profile & placements from registry or authoritative store
  const activeRecord = useMemo(() => {
    return ingestedPersonsRegistry[personId] || (storedPersonsData as any)[personId] || ingestedPersonsRegistry['001ME'] || (storedPersonsData as any)['001ME'];
  }, [personId]);

  const activeProfile = activeRecord.profile;

  // Natal Lagna Sign Index (1..12) dynamically derived from person's birth_lagna
  const natalLagnaIdx = useMemo(() => {
    return getSignIndexFromName(activeProfile.birth_lagna, 9);
  }, [activeProfile.birth_lagna]);

  // Natal Janma Rashi Index (1..12) dynamically derived from person's birth_rashi
  const natalRashiIdx = useMemo(() => {
    return getSignIndexFromName(activeProfile.birth_rashi, 8);
  }, [activeProfile.birth_rashi]);

  // D1 Natal Placements for this native
  const natalD1Placements = useMemo(() => {
    return activeRecord.placements.filter(p => p.chart_type === 'D1');
  }, [activeRecord]);

  // Active Evaluation Date object
  const activeDate = useMemo(() => {
    return new Date(Date.UTC(selectedYear, selectedMonth, selectedDay, 12, 0, 0));
  }, [selectedYear, selectedMonth, selectedDay]);

  const activeDateIsoStr = useMemo(() => {
    return activeDate.toISOString().slice(0, 10);
  }, [activeDate]);

  // User Custom Transit Placements (Overrides default calculated cache)
  const storageKey = useMemo(() => {
    return `vedic_transit_override_${personId}_${selectedYear}_${selectedMonth}`;
  }, [personId, selectedYear, selectedMonth]);

  // Collapsible section toggles for Monthly View
  const [expandTimelineControls, setExpandTimelineControls] = useState<boolean>(true);
  const [expandTransitChart, setExpandTransitChart] = useState<boolean>(true);
  const [expandEventEngine, setExpandEventEngine] = useState<boolean>(true);
  const [expandSpecialEventsDetail, setExpandSpecialEventsDetail] = useState<boolean>(false);


  const [savedOverrides, setSavedOverrides] = useState<Record<string, number>>(() => {
    try {
      const stored = localStorage.getItem(`vedic_transit_override_${personId}_${selectedYear}_${selectedMonth}`);
      return stored ? JSON.parse(stored) : {};
    } catch {
      return {};
    }
  });

  // Track staged changes during drag/move before clicking "Ingest / Inject"
  const [stagedOverrides, setStagedOverrides] = useState<Record<string, number> | null>(null);

  // Drag and drop states
  const [draggedGraha, setDraggedGraha] = useState<string | null>(null);
  const [dropTargetSign, setDropTargetSign] = useState<number | null>(null);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);
  const [activePickerGraha, setActivePickerGraha] = useState<string | null>(null);

  // Sync saved overrides when year/month/native changes
  React.useEffect(() => {
    try {
      const stored = localStorage.getItem(storageKey);
      setSavedOverrides(stored ? JSON.parse(stored) : {});
      setStagedOverrides(null);
      setSaveSuccessMsg(null);
    } catch {
      setSavedOverrides({});
      setStagedOverrides(null);
    }
  }, [storageKey]);

  // Baseline astronomical ephemeris positions
  const baseTransitPlacements = useMemo(() => {
    const grahaKeys = ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn', 'Rahu', 'Ketu'];
    return grahaKeys.map(k => getGrahaTransitPosition(k, activeDate, natalLagnaIdx, natalRashiIdx));
  }, [activeDate, natalLagnaIdx, natalRashiIdx]);

  // Active Effective Transit Placements: Pick up directly from Chart customizations (overrides cache)
  const activeEffectiveOverrides = stagedOverrides !== null ? stagedOverrides : savedOverrides;
  const isCustomIngested = Object.keys(savedOverrides).length > 0;
  const hasStagedChanges = stagedOverrides !== null && Object.keys(stagedOverrides).length > 0;

  // Compute Active Month Transits (Gochara) using custom chart placements if modified
  const transitPlacements = useMemo(() => {
    return baseTransitPlacements.map(tp => {
      const customSignIdx = activeEffectiveOverrides[tp.graha_key];
      if (customSignIdx && customSignIdx >= 1 && customSignIdx <= 12) {
        const signDef = SOUTH_INDIAN_SIGNS.find(s => s.index === customSignIdx) || SOUTH_INDIAN_SIGNS[0];
        const houseFromLagna = ((customSignIdx - natalLagnaIdx + 12) % 12) + 1;
        const houseFromMoon = ((customSignIdx - natalRashiIdx + 12) % 12) + 1;
        // Keep precise degree in sign (or fallback to original degree_in_sign_float)
        const degInSign = tp.degree_in_sign_float || 15.0;
        const totalLongitude = (customSignIdx - 1) * 30.0 + degInSign;
        const customPadaChara = getNakshatraAndPadaFromLongitude(totalLongitude);
        return {
          ...tp,
          transit_rashi_index: customSignIdx,
          transit_rashi_name: signDef.eng,
          transit_rashi_tamil: signDef.tamil,
          rashi_lord: signDef.lord,
          graha_pada_chara: customPadaChara,
          relative_to_natal_lagna: {
            house_number: houseFromLagna,
            house_title: `House ${houseFromLagna} (${signDef.eng.split(' ')[0]})`,
            description: `Transiting House ${houseFromLagna} from Natal Lagna (Custom Chart Ingested)`
          },
          relative_to_natal_rashi: {
            house_number: houseFromMoon,
            house_title: `House ${houseFromMoon} (${signDef.eng.split(' ')[0]})`,
            description: `Transiting House ${houseFromMoon} from Natal Moon (Custom Chart Ingested)`
          },
          is_custom_user_adjusted: true
        };
      }
      return tp;
    });
  }, [baseTransitPlacements, activeEffectiveOverrides, natalLagnaIdx, natalRashiIdx]);

  // Days count for active selected month
  const daysInMonth = useMemo(() => {
    return new Date(selectedYear, selectedMonth + 1, 0).getDate();
  }, [selectedYear, selectedMonth]);

  // Ensure selectedDay stays valid when month changes
  React.useEffect(() => {
    if (selectedDay > daysInMonth) {
      setSelectedDay(daysInMonth);
    }
  }, [daysInMonth, selectedDay]);

  // Compute all sign & motion-phase (Direct vs Retrograde) spans for each planet across the whole selected month
  const monthlyGrahaSpans = useMemo(() => {
    const grahaKeys = ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn', 'Rahu', 'Ketu'];
    const results: {
      graha_key: string;
      graha_name: string;
      graha_tamil: string;
      sign_index: number;
      sign_name: string;
      sign_tamil: string;
      start_day: number;
      end_day: number;
      is_retrograde: boolean;
      motion_type: 'Normal' | 'Vakra' | 'Adisara';
      is_exalted: boolean;
      is_own_sign: boolean;
      is_custom: boolean;
    }[] = [];

    for (const gKey of grahaKeys) {
      const userOverride = activeEffectiveOverrides[gKey];
      if (userOverride && userOverride >= 1 && userOverride <= 12) {
        const signDef = SOUTH_INDIAN_SIGNS.find(s => s.index === userOverride) || SOUTH_INDIAN_SIGNS[0];
        results.push({
          graha_key: gKey,
          graha_name: gKey,
          graha_tamil: baseTransitPlacements.find(p => p.graha_key === gKey)?.graha_tamil || gKey,
          sign_index: userOverride,
          sign_name: signDef.eng,
          sign_tamil: signDef.tamil,
          start_day: 1,
          end_day: daysInMonth,
          is_retrograde: false,
          motion_type: 'Normal',
          is_exalted: (gKey === 'Venus' && userOverride === 12) || (gKey === 'Sun' && userOverride === 1) || (gKey === 'Jupiter' && userOverride === 4) || (gKey === 'Saturn' && userOverride === 7) || (gKey === 'Mars' && userOverride === 10),
          is_own_sign: getLordOwnedSigns(gKey).includes(userOverride),
          is_custom: true
        });
        continue;
      }

      let currSign = -1;
      let currRetro = false;
      let currMotion: 'Normal' | 'Vakra' | 'Adisara' = 'Normal';
      let spanStart = 1;
      let samplePos: any = null;
      const trackAdisaraSplit = gKey === 'Jupiter' || gKey === 'Saturn';

      for (let d = 1; d <= daysInMonth; d++) {
        const dt = new Date(Date.UTC(selectedYear, selectedMonth, d, 12, 0, 0));
        const pos = getGrahaTransitPosition(gKey, dt, natalLagnaIdx, natalRashiIdx);
        const posMotion: 'Normal' | 'Vakra' | 'Adisara' = pos.motion_type || (pos.is_retrograde ? 'Vakra' : 'Normal');
        const motionChanged = trackAdisaraSplit ? posMotion !== currMotion : !!pos.is_retrograde !== currRetro;
        if (currSign === -1) {
          currSign = pos.transit_rashi_index;
          currRetro = !!pos.is_retrograde;
          currMotion = posMotion;
          spanStart = d;
          samplePos = pos;
        } else if (pos.transit_rashi_index !== currSign || !!pos.is_retrograde !== currRetro || motionChanged) {
          const signDef = SOUTH_INDIAN_SIGNS.find(s => s.index === currSign) || SOUTH_INDIAN_SIGNS[0];
          results.push({
            graha_key: gKey,
            graha_name: samplePos?.graha_name || gKey,
            graha_tamil: samplePos?.graha_tamil || gKey,
            sign_index: currSign,
            sign_name: signDef.eng,
            sign_tamil: signDef.tamil,
            start_day: spanStart,
            end_day: d - 1,
            is_retrograde: currRetro,
            motion_type: currMotion,
            is_exalted: (gKey === 'Venus' && currSign === 12) || (gKey === 'Sun' && currSign === 1) || (gKey === 'Jupiter' && currSign === 4) || (gKey === 'Saturn' && currSign === 7) || (gKey === 'Mars' && currSign === 10),
            is_own_sign: getLordOwnedSigns(gKey).includes(currSign),
            is_custom: false
          });
          currSign = pos.transit_rashi_index;
          currRetro = !!pos.is_retrograde;
          currMotion = posMotion;
          spanStart = d;
          samplePos = pos;
        }
      }

      if (currSign !== -1 && samplePos) {
        const signDef = SOUTH_INDIAN_SIGNS.find(s => s.index === currSign) || SOUTH_INDIAN_SIGNS[0];
        results.push({
          graha_key: gKey,
          graha_name: samplePos.graha_name,
          graha_tamil: samplePos.graha_tamil,
          sign_index: currSign,
          sign_name: signDef.eng,
          sign_tamil: signDef.tamil,
          start_day: spanStart,
          end_day: daysInMonth,
          is_retrograde: currRetro,
          motion_type: currMotion,
          is_exalted: (gKey === 'Venus' && currSign === 12) || (gKey === 'Sun' && currSign === 1) || (gKey === 'Jupiter' && currSign === 4) || (gKey === 'Saturn' && currSign === 7) || (gKey === 'Mars' && currSign === 10),
          is_own_sign: getLordOwnedSigns(gKey).includes(currSign),
          is_custom: false
        });
      }
    }

    return results;
  }, [selectedYear, selectedMonth, daysInMonth, activeEffectiveOverrides, baseTransitPlacements, natalLagnaIdx, natalRashiIdx]);

  // Major Ingresses, Same-Sign Retrograde/Direct Stations, Adisara & Exaltations in the selected month
  const monthlyKeyIngresses = useMemo(() => {
    return monthlyGrahaSpans.filter(span => {
      return span.start_day > 1 || span.is_exalted || span.motion_type === 'Adisara' || (span.is_retrograde && span.graha_key !== 'Rahu' && span.graha_key !== 'Ketu');
    });
  }, [monthlyGrahaSpans]);

  // Move a planet to a new house on the chart
  const handleMoveGraha = (grahaKey: string, targetSignIndex: number) => {
    const current = stagedOverrides !== null ? { ...stagedOverrides } : { ...savedOverrides };
    current[grahaKey] = targetSignIndex;
    setStagedOverrides(current);
    setSaveSuccessMsg(null);
  };

  // Ingest/Inject button action: locks the changes directly from chart and overrides cache
  const handleIngestCustomPlacements = () => {
    const toSave = stagedOverrides !== null ? stagedOverrides : savedOverrides;
    setSavedOverrides(toSave);
    setStagedOverrides(null);
    try {
      localStorage.setItem(storageKey, JSON.stringify(toSave));
    } catch (e) {
      console.warn('LocalStorage error saving custom transits:', e);
    }
    setSaveSuccessMsg('✓ Custom transit placements ingested directly from Chart! Cache overridden and all downstream analysis updated.');
    setTimeout(() => setSaveSuccessMsg(null), 7000);
  };

  // Reset to default astronomical calculation
  const handleResetCustomPlacements = () => {
    setStagedOverrides(null);
    setSavedOverrides({});
    try {
      localStorage.removeItem(storageKey);
    } catch {}
    setSaveSuccessMsg('↺ Restored standard astronomical ephemeris positions.');
    setTimeout(() => setSaveSuccessMsg(null), 4000);
  };

  // Resolve Active Vimshottari Dasha Hierarchy for Selected Date dynamically
  const activeDashaHierarchy = useMemo(() => {
    return getVimshottariDashaForDate(activeDateIsoStr, activeRecord.dashaRecords, activeRecord.profile);
  }, [activeDateIsoStr, activeRecord.dashaRecords, activeRecord.profile]);

  // Houses ruled or occupied by the active PD Lord
  const pdLordOwnedSigns = useMemo(() => {
    return getLordOwnedSigns(activeDashaHierarchy.pratyantardasha);
  }, [activeDashaHierarchy.pratyantardasha]);

  // Signs aspected by the transiting PD Lord in Gochara
  const pdLordTransitAspectTargets = useMemo(() => {
    const pdShort = activeDashaHierarchy.pratyantardasha.split(' ')[0].toLowerCase();
    const pdTransit = transitPlacements.find(tp => tp.graha_key.toLowerCase().includes(pdShort));
    if (!pdTransit) return [];
    return calculateGrahaDrishti(pdTransit.transit_rashi_index, pdTransit.graha_key).map(a => a.targetSignIndex);
  }, [activeDashaHierarchy.pratyantardasha, transitPlacements]);

  // PD Micro-Focus Slider Mode (OFF = Standard All Houses, ON = Focus on PD Lord Domain)
  const [isMicroPdFocus, setIsMicroPdFocus] = useState<boolean>(false);

  // Astrological Rule Engine configuration state
  const [rules] = useState<AstroRule[]>(DEFAULT_RULES);

  // Compute House Activation Scores across the 12 houses
  const houseActivations = useMemo(() => {
    const transitWithAspects = transitPlacements.map(tp => ({
      graha_key: tp.graha_key,
      transit_rashi_index: tp.transit_rashi_index,
      aspect_targets: calculateGrahaDrishti(tp.transit_rashi_index, tp.graha_key).map(a => a.targetSignIndex)
    }));

    const natalSimple = natalD1Placements.map(np => {
      const signMeta = SOUTH_INDIAN_SIGNS.find(s => {
        const norm = np.rashi_name.toLowerCase();
        return s.eng.toLowerCase().includes(norm) || norm.includes(s.tamil);
      });
      return {
        body_name: np.body_name,
        rashi_index: signMeta ? signMeta.index : 9
      };
    });

    return evaluateHouseActivations(rules, {
      natalLagnaIdx,
      natalRashiIdx,
      activePdLord: activeDashaHierarchy.pratyantardasha,
      activeAdLord: activeDashaHierarchy.antardasha,
      activeMdLord: activeDashaHierarchy.mahadasha,
      pdLordOwnedSigns,
      transitPlanets: transitWithAspects,
      natalPlanets: natalSimple
    });
  }, [rules, transitPlacements, natalD1Placements, activeDashaHierarchy, pdLordOwnedSigns]);



  // Milestone M4: Multi-LLM Provider & Audio Voice Inspector States
  const [selectedLlmProvider, setSelectedLlmProvider] = useState<LLMProviderId>(() => {
    try {
      const saved = typeof window !== 'undefined' ? (localStorage.getItem('astro_llm_provider') as LLMProviderId) : null;
      if (saved && LLM_PROVIDERS[saved]) return saved;
    } catch {}
    return 'gemini_pro';
  });
  const [inspectorHouseContext, setInspectorHouseContext] = useState<VedicHouseContext | null>(null);
  const [isInspectorOpen, setIsInspectorOpen] = useState<boolean>(false);
  const [reportAutoRunTimestamp, setReportAutoRunTimestamp] = useState<number | undefined>(undefined);
  const [liveEventEngineSuperset, setLiveEventEngineSuperset] = useState<EventManufacturingSupersetPayload | null>(null);
  const [isBatchModalOpen, setIsBatchModalOpen] = useState<boolean>(false);
  const [isOriginalSourceModalOpen, setIsOriginalSourceModalOpen] = useState<boolean>(false);
  const [originalSourceInitialDomain, setOriginalSourceInitialDomain] = useState<OriginalSourceDomain>('master');

  const [geminiKeyInput, setGeminiKeyInput] = useState<string>(() => {
    return (typeof window !== 'undefined' ? localStorage.getItem('astro_gemini_api_key') : '') || '';
  });
  const [isTestingGemini, setIsTestingGemini] = useState<boolean>(false);
  const [geminiTestFeedback, setGeminiTestFeedback] = useState<{ success: boolean; message: string } | null>(null);

  const handleTestGeminiInHeader = async () => {
    setIsTestingGemini(true);
    setGeminiTestFeedback(null);
    try {
      const res = await testGeminiConnection(geminiKeyInput);
      setGeminiTestFeedback({
        success: !!res.success,
        message: res.success ? 'Active & Connected' : (res.error ? (res.error.includes('401') ? '401 Service Account Deleted/Disabled' : res.error.slice(0, 35) + '...') : 'Failed')
      });
    } catch (e: any) {
      setGeminiTestFeedback({
        success: false,
        message: 'Ping Failed'
      });
    } finally {
      setIsTestingGemini(false);
    }
  };

  // Compute Moon (Chandra) 2.25-day sign progression across the selected month
  const monthlyMoonSpans = useMemo(() => {
    return calculateMonthlyMoonSpans(selectedYear, selectedMonth, natalLagnaIdx);
  }, [selectedYear, selectedMonth, natalLagnaIdx]);

  // Exact Waxing (Shukla) vs Waning (Krishna) Moon phase for the active viewing date
  const activeMoonPhase = useMemo(() => {
    return getMoonPhaseForDate(activeDate);
  }, [activeDate]);

  // Live Real-Time Moon (Right Now in IST) + its 4 Padas (P1..P4)
  const liveMoonNow = useMemo(() => {
    const dt = new Date(liveNowMs);
    const istNow = formatUtcMsToIst(liveNowMs);
    const pos = getGrahaTransitPosition('Moon', dt, natalLagnaIdx, natalRashiIdx);
    const phaseInfo = getMoonPhaseForDate(dt);
    const signDef = SOUTH_INDIAN_SIGNS.find(s => s.index === pos.transit_rashi_index) || SOUTH_INDIAN_SIGNS[0];
    const signLordFull = signDef.lord || pos.rashi_lord;
    const signLordShort = signLordFull.split(' ')[0];
    const currentPadaSpan = getMoonPadaSpanAtUtcMs(liveNowMs, liveNowMs, activeDate.getTime());
    const nakSpan = getMoonNakshatraSpanAtUtcMs(liveNowMs, activeDate.getTime());
    const fourPadas = getMoonNakshatraFourPadasAtUtcMs(liveNowMs, liveNowMs, activeDate.getTime());

    return {
      istNow,
      pos,
      phaseInfo,
      houseNum: pos.relative_to_natal_lagna.house_number,
      signName: signDef.eng.split(' ')[0],
      signTamil: signDef.tamil,
      signLordship: signLordShort,
      signLordCode: getTwoLetterLordCode(signLordFull),
      nakshatraName: pos.graha_pada_chara.nakshatra_name,
      starLordCode: getTwoLetterLordCode(pos.graha_pada_chara.nakshatra_lord || getNakshatraLordByName(pos.graha_pada_chara.nakshatra_name)),
      currentPadaSpan,
      nakSpan,
      fourPadas,
      isSelectedTodayIst:
        istNow.istYear === selectedYear &&
        istNow.istMonth === selectedMonth &&
        istNow.istDay === selectedDay
    };
  }, [liveNowMs, natalLagnaIdx, natalRashiIdx, activeDate, selectedYear, selectedMonth, selectedDay]);

  // Daily Moon (Chandra) progression across the whole selected month with exact IST Pada (P1..P4) From/To timings
  const dailyMoonMonthTimeline = useMemo(() => {
    const weekdayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const customMoonSign = activeEffectiveOverrides['Moon'];

    interface DayNakshatraPadaGroup {
      nakshatraName: string;
      starLordCode: string;
      spanRangeIst: string;
      padas: MoonPadaSpanIST[];
    }

    const entries: {
      day: number;
      dateLabel: string;
      weekday: string;
      isoStr: string;
      phase: 'Waxing' | 'Waning';
      paksha: string;
      illuminationPct: number;
      houseNum: number;
      signIndex: number;
      signName: string;
      signTamil: string;
      signLordship: string;
      signLordCode: string;
      nakshatraName: string;
      pada: number;
      starLordName: string;
      starLordCode: string;
      nakshatraGroups: DayNakshatraPadaGroup[];
      isCurrent: boolean;
      isNext: boolean;
      isPast: boolean;
      isCustomOverride: boolean;
    }[] = [];

    for (let d = 1; d <= daysInMonth; d++) {
      const dt = new Date(Date.UTC(selectedYear, selectedMonth, d, 12, 0, 0));
      const chartRefUtcMs = dt.getTime();
      const moonPhase = getMoonPhaseForDate(dt);
      const basePos = getGrahaTransitPosition('Moon', dt, natalLagnaIdx, natalRashiIdx);
      const isCurrent = d === selectedDay;
      const useOverride = isCurrent && !!customMoonSign && customMoonSign >= 1 && customMoonSign <= 12;

      let signIndex = basePos.transit_rashi_index;
      let signDef = SOUTH_INDIAN_SIGNS.find(s => s.index === signIndex) || SOUTH_INDIAN_SIGNS[0];
      let houseNum = basePos.relative_to_natal_lagna.house_number;
      let nakshatraName = basePos.graha_pada_chara.nakshatra_name;
      let pada = basePos.graha_pada_chara.pada;
      let starLordName = basePos.graha_pada_chara.nakshatra_lord || getNakshatraLordByName(nakshatraName);
      const nakshatraGroups: DayNakshatraPadaGroup[] = [];

      if (useOverride && customMoonSign) {
        signIndex = customMoonSign;
        signDef = SOUTH_INDIAN_SIGNS.find(s => s.index === customMoonSign) || SOUTH_INDIAN_SIGNS[0];
        houseNum = ((customMoonSign - natalLagnaIdx + 12) % 12) + 1;
        const degInSign = basePos.degree_in_sign_float || 15.0;
        const customPada = getNakshatraAndPadaFromLongitude((customMoonSign - 1) * 30.0 + degInSign);
        nakshatraName = customPada.nakshatra_name;
        pada = customPada.pada;
        starLordName = customPada.nakshatra_lord || getNakshatraLordByName(nakshatraName);
      } else {
        const dayPadas = getMoonPadasForIstDay(
          selectedYear,
          selectedMonth,
          d,
          liveNowMs,
          chartRefUtcMs
        );
        const dayNaks: MoonNakshatraSpanIST[] = getMoonNakshatrasForIstDay(
          selectedYear,
          selectedMonth,
          d,
          chartRefUtcMs
        );
        for (const pSpan of dayPadas) {
          let grp = nakshatraGroups.find(g => g.nakshatraName === pSpan.nakshatraName);
          if (!grp) {
            const nakMeta = dayNaks.find(n => n.nakshatraIndex === pSpan.nakshatraIndex);
            grp = {
              nakshatraName: pSpan.nakshatraName,
              starLordCode: getTwoLetterLordCode(pSpan.nakshatraLord),
              spanRangeIst: nakMeta ? `${nakMeta.fromIstFull} → ${nakMeta.toIstFull} IST` : '',
              padas: []
            };
            nakshatraGroups.push(grp);
          }
          grp.padas.push(pSpan);
        }
      }

      const signLordFull = signDef.lord || basePos.rashi_lord;
      const signLordShort = signLordFull.split(' ')[0];

      entries.push({
        day: d,
        dateLabel: `${MONTH_NAMES[selectedMonth].slice(0, 3)} ${d}`,
        weekday: weekdayNames[dt.getUTCDay()],
        isoStr: dt.toISOString().slice(0, 10),
        phase: moonPhase.phase,
        paksha: moonPhase.paksha,
        illuminationPct: moonPhase.illuminationPct,
        houseNum,
        signIndex,
        signName: signDef.eng.split(' ')[0],
        signTamil: signDef.tamil,
        signLordship: signLordShort,
        signLordCode: getTwoLetterLordCode(signLordFull),
        nakshatraName,
        pada,
        starLordName: starLordName.split(' ')[0],
        starLordCode: getTwoLetterLordCode(starLordName),
        nakshatraGroups,
        isCurrent,
        isNext: d > selectedDay,
        isPast: d < selectedDay,
        isCustomOverride: useOverride
      });
    }

    const currentEntry = entries.find(e => e.isCurrent) || null;
    const nextDays = entries.filter(e => e.isNext);
    const pastDays = entries.filter(e => e.isPast).reverse();

    return { entries, currentEntry, nextDays, pastDays };
  }, [selectedYear, selectedMonth, selectedDay, daysInMonth, natalLagnaIdx, natalRashiIdx, activeEffectiveOverrides, liveNowMs]);

  // Sitting-only transit timelines (stay dates, current star & star lord, stars traversed + natal-star crossings)
  const selectedHouseSittingTimeline = useMemo(() => {
    if (selectedHouseBubble === null) return null;
    const signDef = SOUTH_INDIAN_SIGNS.find(s => s.index === selectedHouseBubble);
    if (!signDef) return null;

    const sittingInHouse = transitPlacements.filter(
      tp => tp.transit_rashi_index === selectedHouseBubble
    );
    if (sittingInHouse.length === 0) return [];

    const sittingKeys = sittingInHouse.map(tp => tp.graha_key);
    const customMoved = new Set(
      sittingInHouse
        .filter(tp => (tp as any).is_custom_user_adjusted)
        .map(tp => tp.graha_key)
    );

    const natalInHouse = natalD1Placements.filter(p => {
      const norm = p.rashi_name.toLowerCase();
      const signNorm = signDef.eng.toLowerCase();
      return signNorm.includes(norm) || norm.includes(signDef.tamil);
    });
    const natalTargets: HouseNatalStarTarget[] = natalInHouse
      .map(np => {
        let canonical = toCanonicalNakshatraName(np.nakshatra_name);
        if (!canonical && np.degree_sputa) {
          const degMatch = np.degree_sputa.match(/(\d+)\s*°\s*(\d+)?/);
          if (degMatch) {
            const deg = Number(degMatch[1]) + (Number(degMatch[2] || 0) / 60);
            canonical = getNakshatraAndPadaFromLongitude((selectedHouseBubble - 1) * 30 + deg).nakshatra_name;
          }
        }
        return {
          bodyName: np.body_name,
          canonicalStar: canonical,
          rawStar: np.nakshatra_name || canonical,
          pada: np.pada,
          degreeSputa: np.degree_sputa
        };
      })
      .filter(nt => Boolean(nt.canonicalStar));

    return calculateSittingGrahasInHouseTimeline(
      selectedHouseBubble,
      activeDate,
      natalLagnaIdx,
      natalRashiIdx,
      natalTargets,
      sittingKeys,
      customMoved
    );
  }, [selectedHouseBubble, transitPlacements, activeDate, natalD1Placements, natalLagnaIdx, natalRashiIdx]);

  // Compute Prior-Month Tail Lookback (Last 3 Days of Preceding Month -> Day 1 Boundary)
  const priorMonthTailData = useMemo(() => {
    const day1Utc = new Date(Date.UTC(selectedYear, selectedMonth, 1, 12, 0, 0));
    const DAY_MS = 24 * 60 * 60 * 1000;
    const tailDates = [-3, -2, -1].map(offset => new Date(day1Utc.getTime() + offset * DAY_MS));
    const boundaryAlerts: string[] = [];
    const summaryLines: string[] = [];

    for (const g of ['Jupiter', 'Saturn', 'Mars', 'Sun', 'Mercury', 'Venus']) {
      if (activeEffectiveOverrides[g]) continue;
      const tailPositions = tailDates.map(dt => ({
        dateStr: dt.toISOString().slice(0, 10),
        pos: getGrahaTransitPosition(g, dt, natalLagnaIdx, natalRashiIdx)
      }));
      const day1Pos = getGrahaTransitPosition(g, day1Utc, natalLagnaIdx, natalRashiIdx);
      const day1Str = day1Utc.toISOString().slice(0, 10);
      const chain = [...tailPositions, { dateStr: day1Str, pos: day1Pos }];

      let hadSignChange = false;
      let hadMotionChange = false;
      for (let i = 1; i < chain.length; i++) {
        const prev = chain[i - 1];
        const curr = chain[i];
        if (prev.pos.transit_rashi_index !== curr.pos.transit_rashi_index) {
          hadSignChange = true;
          const mLabel = curr.pos.motion_type === 'Adisara' ? ' [ADISARA / Accelerated]' : curr.pos.is_retrograde ? ' [Retrograde / Vakra]' : '';
          boundaryAlerts.push(
            `PRIOR BOUNDARY INGRESS (${prev.dateStr}→${curr.dateStr}): ${toCleanEnglishPlanet(g)} shifted from ${toCleanEnglishSign(prev.pos.transit_rashi_name)} (${prev.pos.degree_sputa}) into ${toCleanEnglishSign(curr.pos.transit_rashi_name)} (${curr.pos.degree_sputa})${mLabel} right entering ${MONTH_NAMES[selectedMonth]} 1`
          );
        }
        if ((prev.pos.motion_type || 'Normal') !== (curr.pos.motion_type || 'Normal')) {
          hadMotionChange = true;
        }
      }

      const isSlowOrBoundary = hadSignChange || hadMotionChange || g === 'Jupiter' || g === 'Saturn' || g === 'Mars';
      if (isSlowOrBoundary) {
        const pts = chain.map(item => {
          const shortDate = item.dateStr.slice(5);
          const signShort = toCleanEnglishSign(item.pos.transit_rashi_name);
          const degShort = item.pos.degree_sputa ? item.pos.degree_sputa.slice(0, 6) : '';
          const mTag = item.pos.motion_type === 'Adisara' ? '[ADISARA]' : item.pos.is_retrograde ? '[VAKRA]' : '[DIR]';
          return `${shortDate}:${signShort} ${degShort}${mTag}`;
        });
        summaryLines.push(`${toCleanEnglishPlanet(g)}: ${pts.join(' -> ')}`);
      }
    }

    return { boundaryAlerts, summaryLines };
  }, [selectedYear, selectedMonth, activeEffectiveOverrides, natalLagnaIdx, natalRashiIdx]);

  // Compute Ingress, Prior-3-Day Boundary Shifts & Same-Sign Retrograde/Direct/Adisara Station Events
  const monthlyIngressEvents = useMemo(() => {
    const events: string[] = [...priorMonthTailData.boundaryAlerts];
    const trackedGrahas = ['Jupiter', 'Saturn', 'Mars', 'Sun', 'Mercury', 'Venus'];
    for (const g of trackedGrahas) {
      const spans = monthlyGrahaSpans.filter(s => s.graha_key === g);
      if (spans.length > 1) {
        const firstMotion = spans[0].motion_type === 'Adisara'
          ? 'ADISARA (Accelerated Motion)'
          : spans[0].is_retrograde ? 'Retrograde (Vakra)' : 'Direct (Normal)';
        events.push(`${toCleanEnglishPlanet(g)} begins Day ${spans[0].start_day}–${spans[0].end_day} in ${toCleanEnglishSign(spans[0].sign_name)} [${firstMotion}]`);
        for (let i = 1; i < spans.length; i++) {
          const prev = spans[i - 1];
          const curr = spans[i];
          const signEng = toCleanEnglishSign(curr.sign_name);
          const motionStr = curr.motion_type === 'Adisara'
            ? 'ADISARA (Accelerated Motion)'
            : curr.is_retrograde ? 'Retrograde (Vakra)' : 'Direct (Normal Motion)';
          if (prev.sign_index === curr.sign_index && prev.is_retrograde !== curr.is_retrograde) {
            events.push(`${toCleanEnglishPlanet(g)} stations ${curr.is_retrograde ? 'RETROGRADE' : 'DIRECT'} inside same sign ${signEng} on Day ${curr.start_day} (Days ${curr.start_day}–${curr.end_day})`);
          } else if (prev.sign_index === curr.sign_index && prev.motion_type !== curr.motion_type) {
            events.push(`${toCleanEnglishPlanet(g)} transitions motion ${prev.motion_type} -> ${curr.motion_type} inside ${signEng} on Day ${curr.start_day} (Days ${curr.start_day}–${curr.end_day})`);
          } else {
            events.push(`${toCleanEnglishPlanet(g)} enters ${signEng} [${motionStr}] on Day ${curr.start_day} (Days ${curr.start_day}–${curr.end_day})`);
          }
        }
      } else if (spans.length === 1) {
        const motionStr = spans[0].motion_type === 'Adisara'
          ? ' [ADISARA / Accelerated Motion]'
          : spans[0].is_retrograde ? ' [Retrograde / Vakra]' : '';
        events.push(`${toCleanEnglishPlanet(g)} transits continuously in ${toCleanEnglishSign(spans[0].sign_name)}${motionStr} (Days 1–${daysInMonth})`);
      }
    }
    return events;
  }, [monthlyGrahaSpans, daysInMonth, priorMonthTailData]);

  // Compute Monthly Parivartana Yogas, Debilitation / Neecha Bhanga, Same-Sign Stations, Prior-Boundary Ingresses & Adisara Windows
  const vedicSpecialEvents = useMemo(() => {
    const monthStr = String(selectedMonth + 1).padStart(2, '0');
    const startDateStr = `${selectedYear}-${monthStr}-01`;
    const endDateStr = `${selectedYear}-${monthStr}-${String(daysInMonth).padStart(2, '0')}`;
    return analyzeVedicWindowEvents({
      startDateStr,
      endDateStr,
      natalLagnaIdx,
      natalRashiIdx,
      flattenedNatalD1: natalD1Placements.map(np => ({
        body_name: np.body_name,
        rashi_name: np.rashi_name
      })),
      overrides: activeEffectiveOverrides,
      priorTailDays: 3
    });
  }, [selectedYear, selectedMonth, daysInMonth, natalLagnaIdx, natalRashiIdx, natalD1Placements, activeEffectiveOverrides]);

  const monthlyMotionSpansPayload = useMemo(() => {
    return monthlyGrahaSpans
      .filter(s => s.graha_key !== 'Moon')
      .map(s => ({
        grahaKey: s.graha_key,
        signName: toCleanEnglishSign(s.sign_name),
        startDay: s.start_day,
        endDay: s.end_day,
        isRetrograde: s.is_retrograde,
        motionType: s.motion_type
      }));
  }, [monthlyGrahaSpans]);

  // Compute Rule 5: Dasha Triad Delivery Capacity Report
  const dashaDeliveryReport = useMemo(() => {
    const transitWithAspects = transitPlacements.map(tp => ({
      graha_key: tp.graha_key,
      transit_rashi_index: tp.transit_rashi_index,
      aspect_targets: calculateGrahaDrishti(tp.transit_rashi_index, tp.graha_key).map(a => a.targetSignIndex)
    }));

    const natalSimple = natalD1Placements.map(np => {
      const signMeta = SOUTH_INDIAN_SIGNS.find(s => {
        const norm = np.rashi_name.toLowerCase();
        return s.eng.toLowerCase().includes(norm) || norm.includes(s.tamil);
      });
      return {
        body_name: np.body_name,
        rashi_index: signMeta ? signMeta.index : 9
      };
    });

    return calculateDashaDeliveryFactor({
      natalLagnaIdx,
      natalRashiIdx,
      activePdLord: activeDashaHierarchy.pratyantardasha,
      activeAdLord: activeDashaHierarchy.antardasha,
      activeMdLord: activeDashaHierarchy.mahadasha,
      pdLordOwnedSigns,
      transitPlanets: transitWithAspects,
      natalPlanets: natalSimple
    });
  }, [transitPlacements, natalD1Placements, natalLagnaIdx, natalRashiIdx, activeDashaHierarchy, pdLordOwnedSigns]);

  const handleOpenHouseInspector = (signIndex: number) => {
    const signDef = SOUTH_INDIAN_SIGNS.find(s => s.index === signIndex);
    if (!signDef) return;

    const houseNum = ((signIndex - natalLagnaIdx + 12) % 12) + 1;
    const isLagnaHouse = signIndex === natalLagnaIdx;

    const natalOccupants = natalD1Placements.filter(p => {
      const norm = p.rashi_name.toLowerCase();
      const signNorm = signDef.eng.toLowerCase();
      return signNorm.includes(norm) || norm.includes(signDef.tamil);
    });

    const currentTransitsInSign = transitPlacements.filter(
      tp => tp.transit_rashi_index === signDef.index
    );

    const houseActivation = houseActivations.find(ha => ha.signIndex === signDef.index);

    // Full flattened D1 placements with house numbers and nakshatras
    const flattenedD1 = activeRecord.placements
      .filter(p => p.chart_type === 'D1')
      .map(p => {
        const signMeta = SOUTH_INDIAN_SIGNS.find(s => {
          const norm = p.rashi_name.toLowerCase();
          return s.eng.toLowerCase().includes(norm) || norm.includes(s.tamil);
        });
        const sIdx = signMeta ? signMeta.index : 9;
        const hNum = ((sIdx - natalLagnaIdx + 12) % 12) + 1;
        return {
          body_name: p.body_name,
          rashi_name: p.rashi_name,
          degree_sputa: p.degree_sputa,
          nakshatra_name: p.nakshatra_name,
          pada: p.pada,
          house_number: hNum,
          is_retrograde: p.is_retrograde
        };
      });

    // Full flattened D9 placements
    const flattenedD9 = activeRecord.placements
      .filter(p => p.chart_type === 'D9')
      .map(p => ({
        body_name: p.body_name,
        rashi_name: p.rashi_name,
        degree_sputa: p.degree_sputa,
        house_number: p.house_number,
        is_retrograde: p.is_retrograde
      }));

    const ctx: VedicHouseContext = {
      houseNumber: houseNum,
      rashiIndex: signIndex,
      rashiName: toCleanEnglishSign(signDef.eng),
      tamilName: signDef.tamil,
      isLagna: isLagnaHouse,
      activationScore: houseActivation?.totalScore || 0,
      isEventActive: !!houseActivation?.isEventActive,
      matchedRules: (houseActivation?.matchedRules || []).map(r => ({
        ruleId: r.ruleId,
        ruleName: r.ruleName,
        weight: r.weight,
        reason: r.reason
      })),
      natalOccupants: natalOccupants.map(o => ({
        body_name: o.body_name,
        degree_sputa: o.degree_sputa,
        nakshatra_name: o.nakshatra_name
      })),
      transitOccupants: currentTransitsInSign.map(t => ({
        graha_key: t.graha_key,
        degree_sputa: t.degree_sputa,
        nakshatra_name: t.graha_pada_chara?.nakshatra_name,
        pada: t.graha_pada_chara?.pada,
        is_retrograde: t.is_retrograde,
        is_custom: !!(t as any).is_custom_user_adjusted
      })),
      allTransitPlacements: transitPlacements.map(t => {
        const rashiIdx = t.transit_rashi_index;
        const hFromLagna = ((rashiIdx - natalLagnaIdx + 12) % 12) + 1;
        const hFromMoon = ((rashiIdx - natalRashiIdx + 12) % 12) + 1;
        const savForSign = computeSarvashtakavarga(natalLagnaIdx, houseNum, flattenedD1).savTotalPoints[rashiIdx] || 28;

        let aspectsTarget = false;
        let aspectType = '';

        if (rashiIdx === signIndex) {
          aspectsTarget = true;
          aspectType = 'Direct Residence in Target House';
        } else {
          const dist = ((signIndex - rashiIdx + 12) % 12) + 1;
          if (dist === 7) {
            aspectsTarget = true;
            aspectType = '7th Direct Opposition Aspect';
          } else if (t.graha_key === 'Jupiter' && (dist === 5 || dist === 9)) {
            aspectsTarget = true;
            aspectType = `${dist}th Special Trinal Aspect (Jupiter Aspect)`;
          } else if (t.graha_key === 'Saturn' && (dist === 3 || dist === 10)) {
            aspectsTarget = true;
            aspectType = `${dist}th Special Aspect (Saturn Aspect)`;
          } else if (t.graha_key === 'Mars' && (dist === 4 || dist === 8)) {
            aspectsTarget = true;
            aspectType = `${dist}th Special Aspect (Mars Aspect)`;
          } else if ((t.graha_key === 'Rahu' || t.graha_key === 'Ketu') && (dist === 5 || dist === 9)) {
            aspectsTarget = true;
            aspectType = `${dist}th Nodal Trinal Aspect`;
          }
        }

        return {
          graha_key: t.graha_key,
          graha_name: t.graha_name,
          graha_tamil: t.graha_tamil,
          transit_rashi_index: rashiIdx,
          transit_rashi_name: t.transit_rashi_name,
          transit_rashi_tamil: t.transit_rashi_tamil,
          house_from_lagna: hFromLagna,
          house_from_moon: hFromMoon,
          house_from_moon_title: `House ${hFromMoon} from Moon (${RASHI_LIST_META[natalRashiIdx - 1]?.eng || 'Janma Rashi'})`,
          degree_sputa: t.degree_sputa,
          degree_in_sign_float: t.degree_in_sign_float,
          nakshatra_name: t.graha_pada_chara?.nakshatra_name || 'N/A',
          nakshatra_lord: t.graha_pada_chara?.nakshatra_lord || '',
          pada: t.graha_pada_chara?.pada || 1,
          is_retrograde: t.is_retrograde,
          motion_type: t.motion_type || (t.is_retrograde ? 'Vakra' : 'Normal'),
          motion_description: t.motion_description,
          sav_points: savForSign,
          is_custom: !!(t as any).is_custom_user_adjusted,
          aspects_target_house: aspectsTarget,
          aspect_type: aspectType
        };
      }),
      natalLagnaSignName: RASHI_LIST_META[natalLagnaIdx - 1]?.eng || 'Sagittarius',
      natalMoonSignName: RASHI_LIST_META[natalRashiIdx - 1]?.eng || 'Scorpio',
      activeDasha: activeDashaHierarchy,
      selectedMonth,
      selectedYear,
      flattenedNatalD1: flattenedD1,
      flattenedNatalD9: flattenedD9,
      monthlyMoonSpans,
      monthlyIngressEvents,
      monthlyMotionSpans: monthlyMotionSpansPayload,
      priorMonthTailSummary: priorMonthTailData.summaryLines,
      vedicSpecialEvents,
      dashaDeliveryReport,
      // 1. Native Janma Nakshatra foundation
      natalJanmaStar: {
        nakshatra_name: activeProfile.birth_star || 'Anuradha',
        pada: activeProfile.birth_star_pada || 2,
        rashi_name: toCleanEnglishSign(activeProfile.birth_rashi || 'Scorpio'),
        rashi_index: natalRashiIdx
      },
      // 2. Tara Bala for all 9 transiting planets
      taraBalaTransitPlanets: transitPlacements.map(tp => {
        const star = tp.graha_pada_chara?.nakshatra_name || 'Ashwini';
        const pada = tp.graha_pada_chara?.pada || 1;
        const tb = calculateTaraBala(activeProfile.birth_star || 'Anuradha', star);
        return {
          graha_key: tp.graha_key,
          transit_star: star,
          pada,
          taraNumber: tb.taraNumber,
          taraName: tb.taraName,
          taraTamil: tb.taraTamil,
          quality: tb.quality,
          isAuspicious: tb.isAuspicious,
          description: tb.description
        };
      }),
      // 3. Chandra Bala Daily Timeline with Chandrashtama alerts & Moon Tara Bala
      chandraBalaDailyTimeline: (monthlyMoonSpans || []).map(ms => {
        const cb = calculateChandraBala(natalRashiIdx, ms.signIndex);
        // Approximate star for the Moon span (middle of span)
        const approxStarIdx = ((ms.signIndex - 1) * 2 + 1) % 27;
        const approxStar = NAKSHATRAS[approxStarIdx] || 'Rohini';
        const tb = calculateTaraBala(activeProfile.birth_star || 'Anuradha', approxStar);
        let alertFlag: string | undefined = undefined;
        if (cb.isChandrashtama) {
          alertFlag = 'CRITICAL CHANDRASHTAMA WARNING: 8th House from Janma Rashi';
        } else if (ms.houseNumber === houseNum) {
          alertFlag = 'DIRECT INGRESS OVER TARGET HOUSE';
        }
        return {
          dayRange: `Day ${ms.startDay}–${ms.endDay}`,
          moonSignIndex: ms.signIndex,
          moonSignName: ms.signName,
          moonStarName: approxStar,
          houseFromNatalMoon: cb.houseFromMoon,
          isChandrashtama: cb.isChandrashtama,
          isFavorable: cb.isFavorable,
          taraBala: {
            taraNumber: tb.taraNumber,
            taraName: tb.taraName,
            isAuspicious: tb.isAuspicious
          },
          alertFlag
        };
      }),
      // 4. Sarvashtakavarga (SAV) points report
      ashtakavargaPayload: (() => {
        const sav = computeSarvashtakavarga(natalLagnaIdx, houseNum, flattenedD1);
        return {
          targetHousePoints: sav.targetHousePoints,
          targetHouseStrength: sav.targetHouseStrength,
          savPointsDistribution: sav.allHousesOverview
        };
      })(),
      // 5. Rich Dasha Lords Dossier (MD, AD, PD)
      dashaLordsDossier: [
        generateDashaLordDossier('Mahadasha (MD)', activeDashaHierarchy.mahadasha, natalLagnaIdx, houseNum, flattenedD1),
        generateDashaLordDossier('Antardasha (AD)', activeDashaHierarchy.antardasha, natalLagnaIdx, houseNum, flattenedD1),
        generateDashaLordDossier('Pratyantardasha (PD)', activeDashaHierarchy.pratyantardasha, natalLagnaIdx, houseNum, flattenedD1)
      ],
      // 6. House Sthira & Naisargika Karaka Info with Outlet Impacts
      bhavaKarakaInfo: BHAVA_KARAKAS_METADATA[houseNum] || BHAVA_KARAKAS_METADATA[1]
    };

    setInspectorHouseContext(ctx);
    setIsInspectorOpen(true);
  };

  const buildMonthlyHouseContext = (overrideProvider?: LLMProviderId): VedicHouseContext => {
    const flattenedD1 = activeRecord.placements
      .filter(p => p.chart_type === 'D1')
      .map(p => {
        const signMeta = SOUTH_INDIAN_SIGNS.find(s => {
          const norm = p.rashi_name.toLowerCase();
          return s.eng.toLowerCase().includes(norm) || norm.includes(s.tamil);
        });
        const sIdx = signMeta ? signMeta.index : 9;
        const hNum = ((sIdx - natalLagnaIdx + 12) % 12) + 1;
        return {
          body_name: p.body_name,
          rashi_name: p.rashi_name,
          degree_sputa: p.degree_sputa,
          nakshatra_name: p.nakshatra_name,
          pada: p.pada,
          house_number: hNum,
          is_retrograde: p.is_retrograde
        };
      });

    const flattenedD9 = activeRecord.placements
      .filter(p => p.chart_type === 'D9')
      .map(p => ({
        body_name: p.body_name,
        rashi_name: p.rashi_name,
        degree_sputa: p.degree_sputa,
        house_number: p.house_number,
        is_retrograde: p.is_retrograde
      }));

    const recordEnrichment = (activeRecord as any)?.enrichment;
    const effectiveSavPoints = recordEnrichment?.ashtakavarga?.savTotalPoints;
    const monthStartStr = `${selectedYear}-${String(selectedMonth + 1).padStart(2, '0')}-01`;
    const monthEndStr = `${selectedYear}-${String(selectedMonth + 1).padStart(2, '0')}-${String(daysInMonth).padStart(2, '0')}`;
    const overlappingPdIntervals = ((activeProfile.person_id || '001ME') !== '001ME' && Array.isArray(activeRecord.dashaRecords))
      ? activeRecord.dashaRecords
          .map((r: any) => Array.isArray(r)
            ? { mahadasha: r[0], antardasha: r[1], pratyantardasha: r[2], startDate: r[3], endDate: r[4] }
            : { mahadasha: r.mahadasha_lord, antardasha: r.antardasha_lord, pratyantardasha: r.pratyantardasha_lord, startDate: r.start_date, endDate: r.end_date })
          .filter((r: any) => r.startDate <= monthEndStr && r.endDate >= monthStartStr)
      : undefined;

    const ctx: VedicHouseContext = {
      personId: activeProfile.person_id || '001ME',
      originalSourceDomain: originalSourceInitialDomain,
      isComprehensiveMonthly: true,
      activeDomainFilter: 'all',
      isEventActive: false,
      activationScore: 0,
      matchedRules: [],
      natalOccupants: [],
      transitOccupants: [],
      allTransitPlacements: transitPlacements.map(t => {
        const rashiIdx = t.transit_rashi_index;
        const hFromLagna = ((rashiIdx - natalLagnaIdx + 12) % 12) + 1;
        const hFromMoon = ((rashiIdx - natalRashiIdx + 12) % 12) + 1;
        const savForSign = (effectiveSavPoints && effectiveSavPoints[rashiIdx])
          || computeSarvashtakavarga(natalLagnaIdx, undefined, flattenedD1).savTotalPoints[rashiIdx]
          || 28;
        return {
          graha_key: t.graha_key,
          graha_name: t.graha_name,
          graha_tamil: t.graha_tamil,
          transit_rashi_index: rashiIdx,
          transit_rashi_name: t.transit_rashi_name,
          transit_rashi_tamil: t.transit_rashi_tamil,
          house_from_lagna: hFromLagna,
          house_from_moon: hFromMoon,
          house_from_moon_title: `House ${hFromMoon} from Moon (${RASHI_LIST_META[natalRashiIdx - 1]?.eng || 'Janma Rashi'})`,
          degree_sputa: t.degree_sputa,
          degree_in_sign_float: t.degree_in_sign_float,
          nakshatra_name: t.graha_pada_chara?.nakshatra_name || 'N/A',
          nakshatra_lord: t.graha_pada_chara?.nakshatra_lord || '',
          pada: t.graha_pada_chara?.pada || 1,
          is_retrograde: t.is_retrograde,
          motion_type: t.motion_type || (t.is_retrograde ? 'Vakra' : 'Normal'),
          motion_description: t.motion_description,
          sav_points: savForSign,
          is_custom: !!(t as any).is_custom_user_adjusted
        };
      }),
      natalLagnaSignName: RASHI_LIST_META[natalLagnaIdx - 1]?.eng || 'Sagittarius',
      natalMoonSignName: RASHI_LIST_META[natalRashiIdx - 1]?.eng || 'Scorpio',
      activeDasha: activeDashaHierarchy,
      overlappingPdIntervals: overlappingPdIntervals && overlappingPdIntervals.length > 0 ? overlappingPdIntervals : undefined,
      selectedMonth,
      selectedYear,
      flattenedNatalD1: flattenedD1,
      flattenedNatalD9: flattenedD9,
      monthlyMoonSpans,
      monthlyIngressEvents,
      monthlyMotionSpans: monthlyMotionSpansPayload,
      priorMonthTailSummary: priorMonthTailData.summaryLines,
      vedicSpecialEvents,
      dashaDeliveryReport,
      natalJanmaStar: {
        nakshatra_name: activeProfile.birth_star || 'Anuradha',
        pada: activeProfile.birth_star_pada || 2,
        rashi_name: toCleanEnglishSign(activeProfile.birth_rashi || 'Scorpio'),
        rashi_index: natalRashiIdx
      },
      taraBalaTransitPlanets: transitPlacements.map(tp => {
        const star = tp.graha_pada_chara?.nakshatra_name || 'Ashwini';
        const pada = tp.graha_pada_chara?.pada || 1;
        const tb = calculateTaraBala(activeProfile.birth_star || 'Anuradha', star);
        return {
          graha_key: tp.graha_key,
          transit_star: star,
          pada,
          taraNumber: tb.taraNumber,
          taraName: tb.taraName,
          taraTamil: tb.taraTamil,
          quality: tb.quality,
          isAuspicious: tb.isAuspicious,
          description: tb.description
        };
      }),
      chandraBalaDailyTimeline: (monthlyMoonSpans || []).map(ms => {
        const cb = calculateChandraBala(natalRashiIdx, ms.signIndex);
        const approxStarIdx = ((ms.signIndex - 1) * 2 + 1) % 27;
        const approxStar = NAKSHATRAS[approxStarIdx] || 'Rohini';
        const tb = calculateTaraBala(activeProfile.birth_star || 'Anuradha', approxStar);
        let alertFlag: string | undefined = undefined;
        if (cb.isChandrashtama) {
          alertFlag = 'CRITICAL CHANDRASHTAMA WARNING: 8th House from Janma Rashi';
        }
        return {
          dayRange: `Day ${ms.startDay}–${ms.endDay}`,
          moonSignIndex: ms.signIndex,
          moonSignName: ms.signName,
          moonStarName: approxStar,
          houseFromNatalMoon: cb.houseFromMoon,
          isChandrashtama: cb.isChandrashtama,
          isFavorable: cb.isFavorable,
          taraBala: {
            taraNumber: tb.taraNumber,
            taraName: tb.taraName,
            isAuspicious: tb.isAuspicious
          },
          alertFlag
        };
      }),
      shadbalaStrengths: recordEnrichment?.shadbala,
      yogasAndDoshas: recordEnrichment?.yogasAndDoshas,
      vargaCharts: recordEnrichment?.vargas,
      ashtakavargaPayload: (() => {
        if (recordEnrichment?.ashtakavarga) {
          return {
            targetHousePoints: 0,
            targetHouseStrength: 'All-House Distribution',
            savTotalSum: recordEnrichment.ashtakavarga.savTotalSum,
            bavByPlanet: recordEnrichment.ashtakavarga.bavByPlanet,
            lagnaBav: recordEnrichment.ashtakavarga.lagnaBav,
            sodhyaPindas: recordEnrichment.ashtakavarga.sodhyaPindas,
            savPointsDistribution: recordEnrichment.ashtakavarga.allHousesOverview
          };
        }
        const sav = computeSarvashtakavarga(natalLagnaIdx, undefined, flattenedD1);
        return {
          targetHousePoints: 0,
          targetHouseStrength: 'All-House Distribution',
          savPointsDistribution: sav.allHousesOverview
        };
      })(),
      dashaLordsDossier: [
        generateDashaLordDossier('Mahadasha (MD)', activeDashaHierarchy.mahadasha, natalLagnaIdx, undefined, flattenedD1),
        generateDashaLordDossier('Antardasha (AD)', activeDashaHierarchy.antardasha, natalLagnaIdx, undefined, flattenedD1),
        generateDashaLordDossier('Pratyantardasha (PD)', activeDashaHierarchy.pratyantardasha, natalLagnaIdx, undefined, flattenedD1)
      ],
      geminiApiKey: geminiKeyInput || (typeof window !== 'undefined' ? localStorage.getItem('astro_gemini_api_key') : '') || undefined,
      geminiModel: getPreferredGeminiModel(),
      anthropicApiKey: (typeof window !== 'undefined' ? localStorage.getItem('astro_anthropic_api_key') : '') || undefined,
      anthropicModel: (typeof window !== 'undefined' ? localStorage.getItem('astro_anthropic_model') : '') || 'claude-sonnet-5-5',
      preferredLlmProvider: overrideProvider || selectedLlmProvider,
      eventManufacturingSuperset: (() => {
        const matchesLive = Boolean(
          liveEventEngineSuperset &&
          toCleanEnglishPlanet(activeDashaHierarchy.mahadasha) === liveEventEngineSuperset.selectedMd &&
          toCleanEnglishPlanet(activeDashaHierarchy.antardasha) === liveEventEngineSuperset.selectedAd
        );
        const gatePerspRecord = matchesLive && liveEventEngineSuperset
          ? liveEventEngineSuperset.gates.reduce((acc, g, idx) => {
              acc[idx] = g.perspective;
              return acc;
            }, {} as Record<number, 'lagna' | 'rashi' | 'combined'>)
          : undefined;
        return buildEventManufacturingSnapshot({
          selectedMonth,
          selectedYear,
          natalLagnaIdx,
          natalRashiIdx,
          activeDashaHierarchy,
          flattenedD1,
          transitPlacements,
          monthlyMoonSpans,
          monthlyGrahaSpans,
          overrideHandKey: matchesLive ? liveEventEngineSuperset?.deliveringHandKey : undefined,
          gatePerspectives: gatePerspRecord,
          preSynthesizedEvents:
            matchesLive && liveEventEngineSuperset?.usedLiveEventEngineEvents
              ? liveEventEngineSuperset.candidateOrSynthesizedEvents
              : undefined,
          preSynthesizedModel: matchesLive ? liveEventEngineSuperset?.eventEngineModelUsed : undefined,
          vedicSpecialEvents
        });
      })()
    };

    return apply001MEEnrichments(ctx, natalLagnaIdx, natalRashiIdx);
  };

  const handleOpenMonthlyReport = (overrideProvider?: LLMProviderId, autoRun: boolean = true) => {
    if (overrideProvider) {
      setSelectedLlmProvider(overrideProvider);
    }
    const ctx = buildMonthlyHouseContext(overrideProvider);

    setInspectorHouseContext(ctx);
    setIsInspectorOpen(false);

    if (onNavigateToPredictionStudio && autoRun) {
      onNavigateToPredictionStudio(ctx, overrideProvider || selectedLlmProvider);
      return;
    }

    setViewMode('report');
    if (autoRun) {
      setReportAutoRunTimestamp(Date.now());
    }
  };

  // Auto-build report context if user entered in report mode (do NOT auto-run on initial passive tab toggle)
  useEffect(() => {
    if (viewMode === 'report' && !inspectorHouseContext) {
      handleOpenMonthlyReport(undefined, false);
    }
  }, [viewMode, inspectorHouseContext]);

  const handleOpenTopEventInspector = () => {
    handleOpenMonthlyReport();
  };

  // Timeline Navigation Handlers
  const handlePrevMonth = () => {
    if (selectedMonth === 0) {
      setSelectedYear(prev => prev - 1);
      setSelectedMonth(11);
    } else {
      setSelectedMonth(prev => prev - 1);
    }
  };

  const handleNextMonth = () => {
    if (selectedMonth === 11) {
      setSelectedYear(prev => prev + 1);
      setSelectedMonth(0);
    } else {
      setSelectedMonth(prev => prev + 1);
    }
  };

  const handlePrevYear = () => setSelectedYear(prev => prev - 1);
  const handleNextYear = () => setSelectedYear(prev => prev + 1);
  const handleResetToCurrent = () => {
    setSelectedYear(realNow.getFullYear());
    setSelectedMonth(realNow.getMonth());
    setSelectedDay(realNow.getDate());
  };

  // Determine Timeline Era badge
  const isCurrentMonth = selectedYear === realNow.getFullYear() && selectedMonth === realNow.getMonth();
  const isPast = selectedYear < realNow.getFullYear() || (selectedYear === realNow.getFullYear() && selectedMonth < realNow.getMonth());

  // Handle clicking a planet to trigger aspect raycasting
  const handlePlanetClick = (
    e: React.MouseEvent,
    planetName: string,
    signIndex: number,
    signName: string,
    layer: 'natal' | 'transit'
  ) => {
    e.stopPropagation();
    const planetId = `${layer}-${planetName}-${signIndex}`;

    if (activeRaycast && activeRaycast.id === planetId) {
      setActiveRaycast(null);
      return;
    }

    const aspects = calculateGrahaDrishti(signIndex, planetName);
    setActiveRaycast({
      id: planetId,
      name: planetName,
      sourceSignIndex: signIndex,
      sourceSignName: signName,
      layer,
      aspectTargets: aspects
    });
  };

  // Find aspect information for a given sign index
  const getAspectInfoForSign = (signIndex: number) => {
    if (!activeRaycast) return null;
    return activeRaycast.aspectTargets.find(a => a.targetSignIndex === signIndex);
  };

  // Generate Year options from 1976 (birth) to 2070
  const yearOptions = useMemo(() => {
    const years: number[] = [];
    for (let y = 1976; y <= 2065; y++) {
      years.push(y);
    }
    return years;
  }, []);

  return (
    <div
      className="space-y-5"
      onClick={() => {
        setActiveRaycast(null);
        setSelectedHouseBubble(null);
        setActivePickerGraha(null);
        setShowMoonScheduleModal(false);
      }}
    >
      {/* Quick Section View Controls for Monthly View (Breathing Space & Focus Mode) */}
      <div className="glass-panel flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-2xl text-xs">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-slate-600 dark:text-slate-400 font-semibold flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            <span>Monthly View Sections:</span>
          </span>
          <button
            onClick={() => setExpandTimelineControls(!expandTimelineControls)}
            className={`px-2.5 py-1 rounded-lg text-xs font-medium transition cursor-pointer flex items-center gap-1.5 ${
              expandTimelineControls
                ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/40 font-bold shadow-sm'
                : 'glass-control text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-slate-200'
            }`}
          >
            <span>1. Monthly View</span>
            {expandTimelineControls ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>
          <button
            onClick={() => setExpandTransitChart(!expandTransitChart)}
            className={`px-2.5 py-1 rounded-lg text-xs font-medium transition cursor-pointer flex items-center gap-1.5 ${
              expandTransitChart
                ? 'bg-cyan-500/15 text-cyan-800 dark:text-cyan-300 border border-cyan-500/40 font-bold shadow-sm'
                : 'glass-control text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-slate-200'
            }`}
          >
            <span>2. Timeline</span>
            {expandTransitChart ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>
          <button
            onClick={() => setExpandEventEngine(!expandEventEngine)}
            className={`px-2.5 py-1 rounded-lg text-xs font-medium transition cursor-pointer flex items-center gap-1.5 ${
              expandEventEngine
                ? 'bg-purple-500/15 text-purple-800 dark:text-purple-300 border border-purple-500/40 font-bold shadow-sm'
                : 'glass-control text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-slate-200'
            }`}
          >
            <span>3. Event Manufacturing Engine</span>
            {expandEventEngine ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>
        </div>

        <div className="flex items-center gap-2">
          {/* Dedicated View Mode Switcher */}
          <div className="glass-segmented flex items-center gap-1 p-1 rounded-xl">
            <button
              onClick={() => setViewMode('grid')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                viewMode === 'grid'
                  ? 'glass-btn-primary text-slate-950 shadow font-extrabold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-slate-200'
              }`}
              title="Show 4x4 South Indian Matrix Grid"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>4x4 Grid</span>
            </button>
            <button
              onClick={() => handleOpenMonthlyReport()}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                viewMode === 'report'
                  ? 'glass-btn-primary text-slate-950 shadow font-extrabold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-slate-200'
              }`}
              title="Show Comprehensive Full-Page Predictions Report"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Predictions Report</span>
            </button>
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* SECTION 1: TIMELINE CONTROLLER & BI-DIRECTIONAL DATE SCRUBBER */}
      {/* ========================================================================= */}
      <div className="glass-panel rounded-2xl overflow-hidden transition-all">
        <div
          onClick={() => setExpandTimelineControls(!expandTimelineControls)}
          className="glass-header-slab p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-4 cursor-pointer border-b border-slate-300/60 dark:border-white/10 select-none"
        >
          {/* Header Title & Era Indicator */}
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-700 dark:text-amber-400 font-bold shadow-inner">
              <CalendarDays className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white tracking-tight">
                  1. Monthly View
                </h2>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                    isCurrentMonth
                      ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-400 border-emerald-500/35'
                      : isPast
                      ? 'bg-amber-500/15 text-amber-800 dark:text-amber-400 border-amber-500/35'
                      : 'bg-purple-500/15 text-purple-800 dark:text-purple-400 border-purple-500/35'
                  }`}
                >
                  {isCurrentMonth ? '● Current Active Month' : isPast ? '⏪ Historical Backtest' : '⏩ Future Projection'}
                </span>
                {!expandTimelineControls && (
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30">
                    {MONTH_NAMES[selectedMonth]} {selectedDay}, {selectedYear}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-1.5">
                <span>Native: <strong className="text-amber-800 dark:text-amber-300">{activeProfile.person_name}</strong> ({activeProfile.person_id})</span>
                <span className="text-slate-400 dark:text-slate-600">&bull;</span>
                <span>Lagna: <strong className="text-amber-800 dark:text-amber-400">{activeProfile.birth_lagna.split(' ')[0]} (H1)</strong></span>
                <span className="text-slate-400 dark:text-slate-600">&bull;</span>
                <span>Moon Sign: <strong className="text-sky-800 dark:text-sky-300">{activeProfile.birth_rashi.split(' ')[0]}</strong></span>
                <span className="text-slate-400 dark:text-slate-600">&bull;</span>
                <span>Star: <strong className="text-emerald-800 dark:text-emerald-300">{activeProfile.birth_star.split(' ')[0]}</strong></span>
              </p>
            </div>
          </div>

          {/* Menu Controls: Multi-LLM Selector, PD Micro-Focus Slider, Jump to Today & Chevron */}
          <div className="flex flex-wrap items-center gap-2.5" onClick={(e) => e.stopPropagation()}>
            {/* Multi-LLM Provider Selector (SRS Component 4) */}
            <div className="glass-control flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl">
              <Bot className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
              <select
                value={selectedLlmProvider}
                onChange={(e) => {
                  const newProv = e.target.value as LLMProviderId;
                  setSelectedLlmProvider(newProv);
                  localStorage.setItem('astro_llm_provider', newProv);
                }}
                className="bg-transparent text-[11px] font-semibold text-slate-900 dark:text-slate-100 focus:outline-none cursor-pointer pr-1"
                title="Select Multi-LLM Reasoning Engine Provider"
              >
                <option value="local_qwen" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                  {LLM_PROVIDERS.local_qwen.badgeLabel}
                </option>
                <option value="gemini_pro" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                  {LLM_PROVIDERS.gemini_pro.badgeLabel}
                </option>
                <option value="claude_sonnet" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                  {LLM_PROVIDERS.claude_sonnet.badgeLabel}
                </option>
                <option value="claude_haiku" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                  {LLM_PROVIDERS.claude_haiku.badgeLabel}
                </option>
                <option value="claude_fable" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                  {LLM_PROVIDERS.claude_fable.badgeLabel}
                </option>
              </select>
            </div>

            {/* Quick Gemini Key Bar when Gemini Pro is selected */}
            {selectedLlmProvider === 'gemini_pro' && (
              <div className="glass-control flex items-center gap-1.5 px-2.5 py-1 rounded-xl border-purple-500/40 text-[11px]">
                <Key className="w-3 h-3 text-amber-700 dark:text-amber-400" />
                <input
                  type="password"
                  value={geminiKeyInput}
                  onChange={(e) => {
                    const val = e.target.value.trim();
                    setGeminiKeyInput(val);
                    localStorage.setItem('astro_gemini_api_key', val);
                  }}
                  placeholder="Paste Gemini API Key..."
                  className="bg-transparent text-amber-900 dark:text-amber-200 w-32 focus:outline-none font-mono text-[10px] placeholder:text-slate-400 dark:placeholder:text-slate-600"
                  title="Enter your Google Gemini API Key from aistudio.google.com/apikey"
                />
                <button
                  type="button"
                  onClick={handleTestGeminiInHeader}
                  disabled={isTestingGemini}
                  className="px-2 py-0.5 rounded bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-[10px] transition cursor-pointer flex items-center gap-1 disabled:opacity-50"
                  title="Fire a test query ping to verify your Gemini API key"
                >
                  {isTestingGemini ? <RotateCcw className="w-2.5 h-2.5 animate-spin" /> : <span>⚡</span>}
                  <span>{isTestingGemini ? 'Testing...' : 'Test Key'}</span>
                </button>
                {geminiTestFeedback && (
                  <span
                    className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded border ${
                      geminiTestFeedback.success
                        ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/35'
                        : 'bg-rose-500/15 text-rose-800 dark:text-rose-300 border-rose-500/35'
                    }`}
                    title={geminiTestFeedback.message}
                  >
                    {geminiTestFeedback.message}
                  </span>
                )}
              </div>
            )}

            {/* BUTTON 1: SEND PROMPT TO LLM (Primary Single Execution Button) */}
            <button
              onClick={() => handleOpenMonthlyReport(selectedLlmProvider, true)}
              className="glass-btn-primary flex items-center gap-2 px-4 py-2 rounded-xl text-slate-950 font-extrabold transition text-xs cursor-pointer active:scale-95"
              title={`Send prompt to LLM for ${MONTH_NAMES[selectedMonth]} ${selectedYear} using ${LLM_PROVIDERS[selectedLlmProvider].name}`}
            >
              <Sparkles className="w-4 h-4 fill-current" />
              <span>Send Prompt to LLM</span>
            </button>

            {/* BUTTON 2: SCHEDULE OFFLINE LOCAL 14B BATCH */}
            <button
              type="button"
              onClick={() => setIsBatchModalOpen(true)}
              className="glass-control flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-800 dark:text-indigo-200 border-indigo-500/40 font-bold transition text-xs cursor-pointer active:scale-95"
              title={`Schedule headless offline 14B batch (${MONTH_NAMES[selectedMonth]} ${selectedYear}) via npm server command prompt`}
            >
              <Cpu className="w-3.5 h-3.5 text-indigo-700 dark:text-indigo-300" />
              <span>Schedule 14B Batch</span>
            </button>

            {/* BUTTON 3: ORIGINAL SOURCE MASTER + 6 DOMAIN PROMPT LAUNCHER */}
            <div className="glass-control flex items-center rounded-xl border-emerald-500/40 overflow-hidden p-0">
              <button
                type="button"
                onClick={() => {
                  setOriginalSourceInitialDomain('master');
                  setIsOriginalSourceModalOpen(true);
                }}
                className="flex items-center gap-1.5 px-3 py-2 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-800 dark:text-emerald-200 font-bold transition text-xs cursor-pointer"
                title={`Master Prompt (D1 + D9 Base) for ${MONTH_NAMES[selectedMonth]} ${selectedYear}`}
              >
                <Activity className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-300" />
                <span>Master</span>
              </button>
              {(['career', 'finance', 'love', 'family', 'health', 'litigation'] as OriginalSourceDomain[]).map((dom) => (
                <button
                  key={dom}
                  type="button"
                  onClick={() => {
                    setOriginalSourceInitialDomain(dom);
                    setIsOriginalSourceModalOpen(true);
                  }}
                  className="px-2.5 py-2 border-l border-slate-300/60 dark:border-white/10 hover:bg-emerald-500/20 text-slate-700 dark:text-slate-300 hover:text-emerald-800 dark:hover:text-emerald-200 font-semibold transition text-xs capitalize cursor-pointer"
                  title={`Open ${dom.toUpperCase()} prompt (Master + ${dom} Sub-Prompt) for ${MONTH_NAMES[selectedMonth]} ${selectedYear}`}
                >
                  {dom}
                </button>
              ))}
            </div>

            {/* PD Micro-Focus Mode Slider */}
            <div className="glass-control flex items-center gap-2.5 px-3 py-1.5 rounded-xl">
              <div className="flex flex-col text-right">
                <span className="text-[10px] uppercase font-bold tracking-wider text-slate-600 dark:text-slate-400 flex items-center justify-end gap-1">
                  <Zap className={`w-3 h-3 ${isMicroPdFocus ? 'text-amber-600 dark:text-amber-400 animate-pulse' : 'text-slate-400 dark:text-slate-500'}`} />
                  PD Focus
                </span>
                <span className={`text-[10px] font-semibold ${isMicroPdFocus ? 'text-amber-700 dark:text-amber-300 font-bold' : 'text-slate-500'}`}>
                  {isMicroPdFocus ? 'Active' : 'Standard'}
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={isMicroPdFocus}
                onClick={() => setIsMicroPdFocus(!isMicroPdFocus)}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                  isMicroPdFocus ? 'bg-amber-500 shadow-lg shadow-amber-500/30' : 'bg-slate-400/50 dark:bg-slate-700'
                }`}
                title="Toggle PD Micro Focus: Spotlights houses governed by the active PD Lord, while keeping other houses subtly aside"
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white dark:bg-slate-950 shadow-md ring-0 transition duration-200 ease-in-out ${
                    isMicroPdFocus ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {!isCurrentMonth && (
              <button
                onClick={handleResetToCurrent}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-500/20 hover:bg-amber-500 text-amber-800 dark:text-amber-300 hover:text-slate-950 border border-amber-500/35 transition shadow-sm cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Today</span>
              </button>
            )}

            <button
              onClick={() => setExpandTimelineControls(!expandTimelineControls)}
              className="glass-control p-1.5 rounded-lg text-slate-700 dark:text-slate-300 transition cursor-pointer"
              title={expandTimelineControls ? "Minimize Section 1" : "Expand Section 1"}
            >
              {expandTimelineControls ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {expandTimelineControls && (
          <div className="p-4 sm:p-5 space-y-4">
            {/* Date Scrubber & Year/Month Selectors */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
          {/* Month / Year Navigator Buttons */}
          <div className="lg:col-span-7 flex flex-wrap items-center gap-2">
            {/* -1 Year */}
            <button
              onClick={handlePrevYear}
              className="glass-control px-2.5 py-2 rounded-lg text-slate-800 dark:text-slate-200 text-xs font-semibold transition flex items-center gap-1 cursor-pointer"
              title="Previous Year (-1 Yr)"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>-1 Yr</span>
            </button>

            {/* -1 Month */}
            <button
              onClick={handlePrevMonth}
              className="glass-control px-2.5 py-2 rounded-lg text-slate-800 dark:text-slate-200 text-xs font-semibold transition flex items-center gap-1 cursor-pointer"
              title="Previous Month (-1 Mo)"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Prev</span>
            </button>

            {/* Month Dropdown */}
            <select
              value={selectedMonth}
              onChange={e => setSelectedMonth(Number(e.target.value))}
              className="glass-control rounded-lg px-3 py-2 text-xs font-bold text-amber-800 dark:text-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-500 cursor-pointer"
            >
              {MONTH_NAMES.map((m, idx) => (
                <option key={m} value={idx} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                  {m}
                </option>
              ))}
            </select>

            {/* Year Dropdown */}
            <select
              value={selectedYear}
              onChange={e => setSelectedYear(Number(e.target.value))}
              className="glass-control rounded-lg px-3 py-2 text-xs font-bold text-amber-800 dark:text-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-500 cursor-pointer tabular-nums"
            >
              {yearOptions.map(y => (
                <option key={y} value={y} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                  {y}
                </option>
              ))}
            </select>

            {/* +1 Month */}
            <button
              onClick={handleNextMonth}
              className="glass-control px-2.5 py-2 rounded-lg text-slate-800 dark:text-slate-200 text-xs font-semibold transition flex items-center gap-1 cursor-pointer"
              title="Next Month (+1 Mo)"
            >
              <span>Next</span>
              <ChevronRight className="w-4 h-4" />
            </button>

            {/* +1 Year */}
            <button
              onClick={handleNextYear}
              className="glass-control px-2.5 py-2 rounded-lg text-slate-800 dark:text-slate-200 text-xs font-semibold transition flex items-center gap-1 cursor-pointer"
              title="Next Year (+1 Yr)"
            >
              <span>+1 Yr</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>

            {/* Intra-Month Day Selector & Range Slider */}
            <div className="glass-subpanel flex flex-wrap items-center gap-2 text-[11px] px-2.5 py-1 rounded-xl">
              <span className="text-slate-600 dark:text-slate-400 font-medium">Day:</span>
              <button
                type="button"
                onClick={() => setSelectedDay(prev => Math.max(1, prev - 1))}
                className="glass-control p-1 rounded text-slate-800 dark:text-slate-300 text-xs font-bold cursor-pointer"
                title="Previous Day"
              >
                &larr;
              </button>

              <input
                type="range"
                min={1}
                max={daysInMonth}
                value={selectedDay}
                onChange={e => setSelectedDay(Number(e.target.value))}
                className="w-20 sm:w-28 accent-amber-500 cursor-pointer"
                title={`Selected Day: ${selectedDay} of ${daysInMonth}`}
              />

              <span className="font-mono tabular-nums font-bold text-amber-800 dark:text-amber-300 text-xs min-w-[20px] text-center">
                {selectedDay}
              </span>

              <button
                type="button"
                onClick={() => setSelectedDay(prev => Math.min(daysInMonth, prev + 1))}
                className="glass-control p-1 rounded text-slate-800 dark:text-slate-300 text-xs font-bold cursor-pointer"
                title="Next Day"
              >
                &rarr;
              </button>

              <div className="hidden sm:flex items-center gap-1 border-l border-slate-300/60 dark:border-white/10 pl-2">
                {[1, 10, 16, 20, 25].filter(d => d <= daysInMonth).map(d => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setSelectedDay(d)}
                    className={`px-1.5 py-0.5 rounded font-mono tabular-nums text-[10px] font-bold transition cursor-pointer ${
                      selectedDay === d
                        ? 'glass-btn-primary text-slate-950 shadow'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    {d}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setSelectedDay(daysInMonth)}
                  className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold transition cursor-pointer ${
                    selectedDay === daysInMonth
                      ? 'glass-btn-primary text-slate-950 shadow'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800/60'
                  }`}
                >
                  End
                </button>
              </div>
            </div>
          </div>

          {/* Real-Time Vimshottari Dasha Hierarchy Card */}
          <div className="lg:col-span-5 glass-subpanel rounded-xl p-3 flex flex-col justify-between">
            <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400 mb-1.5">
              <span className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-slate-800 dark:text-slate-300">
                <Clock className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                Active Dasha Period
              </span>
              <span className="font-mono tabular-nums text-[10px] text-amber-800 dark:text-amber-400/90 font-bold">
                {activeDashaHierarchy.startDate} &rarr; {activeDashaHierarchy.endDate} ({activeDashaHierarchy.totalDays}d)
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              {/* Maha Dasha */}
              <div className="glass-control rounded-lg p-1.5">
                <span className="text-[10px] uppercase font-semibold text-slate-600 dark:text-slate-400 block">Maha Dasha</span>
                <span className="text-xs font-bold text-amber-800 dark:text-amber-300 truncate block">
                  {activeDashaHierarchy.mahadasha.split(' ')[0]}
                </span>
              </div>

              {/* Antar Dasha */}
              <div className="glass-control rounded-lg p-1.5">
                <span className="text-[10px] uppercase font-semibold text-slate-600 dark:text-slate-400 block">Antar Dasha</span>
                <span className="text-xs font-bold text-sky-800 dark:text-sky-300 truncate block">
                  {activeDashaHierarchy.antardasha.split(' ')[0]}
                </span>
              </div>

              {/* Pratyantar Dasha */}
              <div className="glass-control border-amber-500/50 bg-amber-500/10 rounded-lg p-1.5 shadow-sm ring-1 ring-amber-500/30">
                <span className="text-[10px] uppercase font-bold text-amber-800 dark:text-amber-400 block flex items-center justify-center gap-1">
                  <Zap className="w-2.5 h-2.5 text-amber-700 dark:text-amber-400 animate-pulse" />
                  PD Lord
                </span>
                <span className="text-xs font-extrabold text-amber-900 dark:text-amber-200 truncate block">
                  {activeDashaHierarchy.pratyantardasha.split(' ')[0]}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Selected Month Key Planetary Transits Strip */}
        <div className="pt-2 border-t border-slate-300/60 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
              <Compass className="w-3.5 h-3.5 text-cyan-700 dark:text-cyan-400" />
              <span>Gochara Coordinates ({MONTH_NAMES[selectedMonth]} {selectedDay}, {selectedYear}):</span>
            </span>
            {isCustomIngested && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-500/40 flex items-center gap-1">
                <Check className="w-2.5 h-2.5" />
                Custom Ingestion Active
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            {['Venus', 'Saturn', 'Jupiter', 'Mars', 'Rahu'].map(gKey => {
              const tp = transitPlacements.find(p => p.graha_key === gKey);
              if (!tp) return null;
              const isCustom = (tp as any).is_custom_user_adjusted;
              return (
                <span
                  key={gKey}
                  className={`px-2 py-0.5 rounded-md border flex items-center gap-1 font-mono text-[10px] ${
                    isCustom
                      ? 'bg-emerald-500/15 border-emerald-500/60 text-emerald-900 dark:text-emerald-200 ring-1 ring-emerald-500/40'
                      : 'glass-control text-slate-800 dark:text-slate-300'
                  }`}
                >
                  <strong className={gKey === 'Venus' ? 'text-pink-700 dark:text-pink-300' : gKey === 'Saturn' ? 'text-indigo-700 dark:text-indigo-400' : gKey === 'Jupiter' ? 'text-amber-700 dark:text-yellow-400' : 'text-rose-700 dark:text-rose-400'}>
                    {gKey}:
                  </strong>
                  <span>{tp.transit_rashi_tamil} ({tp.transit_rashi_name.split(' ')[0]})</span>
                  <span className="text-amber-800 dark:text-amber-400/90 tabular-nums">{tp.degree_sputa ? tp.degree_sputa.split(' ')[0] : ''}</span>
                  {tp.is_retrograde && <span className="text-rose-700 dark:text-rose-400 font-bold">(R)</span>}
                  {isCustom && <span className="text-emerald-700 dark:text-emerald-400 font-bold ml-0.5">[Custom]</span>}
                </span>
              );
            })}
          </div>
        </div>

        {/* Monthly Key Planetary Ingresses & Exaltations Strip */}
        {monthlyKeyIngresses.length > 0 && (
          <div className="pt-2 border-t border-slate-300/60 dark:border-white/10 flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-[11px] font-bold text-amber-800 dark:text-amber-400 flex items-center gap-1.5 shrink-0">
              <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 animate-pulse" />
              <span>Transits &amp; Ingresses in {MONTH_NAMES[selectedMonth]} {selectedYear}:</span>
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {monthlyKeyIngresses.map((ing, idx) => {
                const isActiveNow = selectedDay >= ing.start_day && selectedDay <= ing.end_day;
                const prevSameGraha = idx > 0 ? monthlyKeyIngresses[idx - 1] : null;
                const turnedDirectSameSign =
                  prevSameGraha &&
                  prevSameGraha.graha_key === ing.graha_key &&
                  prevSameGraha.sign_index === ing.sign_index &&
                  prevSameGraha.is_retrograde &&
                  !ing.is_retrograde;
                return (
                  <button
                    key={`${ing.graha_key}-${ing.sign_index}-${ing.is_retrograde ? 'R' : 'D'}-${idx}`}
                    type="button"
                    onClick={() => setSelectedDay(ing.start_day)}
                    className={`px-2.5 py-1 rounded-lg text-[10.5px] font-bold border flex items-center gap-1.5 transition cursor-pointer ${
                      isActiveNow
                        ? 'glass-btn-primary text-slate-950 border-amber-400 ring-2 ring-amber-400/70 shadow-md font-extrabold'
                        : ing.is_retrograde
                        ? 'bg-purple-500/15 border-purple-500/50 text-purple-900 dark:text-purple-200 hover:border-purple-400 hover:bg-purple-500/25 shadow-sm'
                        : ing.is_exalted
                        ? 'bg-amber-500/15 border-amber-500/50 text-amber-900 dark:text-amber-300 hover:border-amber-400 hover:bg-amber-500/25 shadow-sm'
                        : 'glass-control text-slate-800 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                    }`}
                    title={`Click to set chart date to Day ${ing.start_day} (${ing.graha_name} in ${ing.sign_name}${ing.is_retrograde ? ' — Retrograde' : ' — Direct'})`}
                  >
                    <span>{ing.graha_key}:</span>
                    <span>{ing.sign_tamil} ({ing.sign_name.split(' ')[0]})</span>
                    <span className="font-mono tabular-nums text-[9px] opacity-80">
                      {MONTH_NAMES[selectedMonth].slice(0, 3)} {ing.start_day}–{ing.end_day}
                    </span>
                    {ing.is_retrograde && (
                      <span className="px-1 py-0.2 rounded bg-purple-600 text-white text-[9px] font-extrabold">
                        ℞ Retro
                      </span>
                    )}
                    {turnedDirectSameSign && (
                      <span className="px-1 py-0.2 rounded bg-emerald-500 text-slate-950 text-[9px] font-extrabold">
                        → Direct
                      </span>
                    )}
                    {ing.motion_type === 'Adisara' && (
                      <span className="px-1 py-0.2 rounded bg-cyan-500 text-slate-950 text-[9px] font-extrabold">
                        ⚡ Adisara
                      </span>
                    )}
                    {ing.is_exalted && (
                      <span className="px-1 py-0.2 rounded bg-amber-500 text-slate-950 text-[9px] font-extrabold">
                        ★ Exalted
                      </span>
                    )}
                    {isActiveNow && <span className="text-[9px] font-extrabold">● Active</span>}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Monthly Special Yogas One-Liner (Parivartana, Neecha Bhanga, Sign Ingresses, Adisara & Same-Sign Stations) */}
        <div className="pt-2 border-t border-slate-300/60 dark:border-white/10 space-y-2 text-xs">
          <div className="glass-subpanel flex flex-wrap items-start justify-between gap-2 bg-gradient-to-r from-indigo-500/10 via-purple-500/10 to-amber-500/10 border border-purple-500/35 rounded-xl px-3 py-2">
            <div className="space-y-1 flex-1 min-w-[260px]">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-extrabold text-amber-800 dark:text-amber-300 flex items-center gap-1">
                  <Zap className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  <span>Month Special Events One-Liner ({MONTH_NAMES[selectedMonth]} {selectedYear} + Prior 3d Boundary):</span>
                </span>
                {vedicSpecialEvents.boundaryIngresses.length > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-900 dark:text-cyan-200 border border-cyan-500/40 text-[10px] font-bold">
                    {vedicSpecialEvents.boundaryIngresses.length} Sign Ingress{vedicSpecialEvents.boundaryIngresses.length > 1 ? 'es' : ''}
                  </span>
                )}
                {vedicSpecialEvents.adisaraWindows.length > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-900 dark:text-sky-200 border border-sky-500/40 text-[10px] font-bold">
                    {vedicSpecialEvents.adisaraWindows.length} Adisara Fast
                  </span>
                )}
                {vedicSpecialEvents.parivartanaYogas.length > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-900 dark:text-amber-200 border border-amber-500/40 text-[10px] font-bold">
                    {vedicSpecialEvents.parivartanaYogas.length} Parivartana
                  </span>
                )}
                {vedicSpecialEvents.debilitationEvents.length > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-900 dark:text-emerald-200 border border-emerald-500/40 text-[10px] font-bold">
                    {vedicSpecialEvents.debilitationEvents.length} Neecha / Neecha Bhanga
                  </span>
                )}
                {vedicSpecialEvents.sameSignStations.length > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-900 dark:text-purple-200 border border-purple-500/40 text-[10px] font-bold">
                    {vedicSpecialEvents.sameSignStations.length} Vakra↔Direct Stations
                  </span>
                )}
              </div>
              <p className="text-[11.5px] text-slate-900 dark:text-slate-100 leading-snug font-medium">
                {vedicSpecialEvents.consolidatedOneLiner}
              </p>
            </div>
            {vedicSpecialEvents.possibleEventsSummary.length > 0 && (
              <button
                type="button"
                onClick={() => setExpandSpecialEventsDetail(prev => !prev)}
                className="glass-control px-2.5 py-1 rounded-lg border-purple-500/40 text-purple-800 dark:text-purple-200 text-[10.5px] font-bold flex items-center gap-1 shrink-0 cursor-pointer transition"
              >
                <span>{expandSpecialEventsDetail ? 'Hide Likely Events' : `What Can Happen (${vedicSpecialEvents.possibleEventsSummary.length})`}</span>
                {expandSpecialEventsDetail ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              </button>
            )}
          </div>

          {expandSpecialEventsDetail && vedicSpecialEvents.possibleEventsSummary.length > 0 && (
            <div className="glass-subpanel rounded-xl p-3 space-y-1.5 text-[11px] text-slate-800 dark:text-slate-200">
              {vedicSpecialEvents.possibleEventsSummary.map((item, idx) => (
                <div key={idx} className="flex items-start gap-2 leading-relaxed">
                  <span className="text-amber-700 dark:text-amber-400 font-bold shrink-0">•</span>
                  <span>{item}</span>
                </div>
              ))}
            </div>
          )}
        </div>
          </div>
        )}
      </div>

      {/* DEDICATED INLINE REPORT VIEW VS 4x4 MATRIX GRID */}
      {viewMode === 'report' ? (
        <div className="space-y-4 animate-fadeIn">
          {/* In-App Fitting Header Bar */}
          <div className="glass-panel flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl">
            <div className="flex items-center gap-3 flex-wrap">
              <button
                onClick={() => setViewMode('grid')}
                className="glass-control flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-slate-800 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white font-bold text-xs transition cursor-pointer shadow-sm"
              >
                <span>← Back to 4x4 Transit Grid</span>
              </button>
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-600 dark:text-slate-400">Predictions for:</span>
                <span className="glass-control text-xs font-bold text-amber-800 dark:text-amber-300 font-mono px-2.5 py-1 rounded-lg">
                  {MONTH_NAMES[selectedMonth]} {selectedYear}
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/35">
                  Full Application View
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="glass-segmented flex items-center rounded-xl p-1">
                <button
                  onClick={handlePrevMonth}
                  className="px-2.5 py-1 rounded-lg text-xs font-bold text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800/60 transition cursor-pointer"
                  title="Previous Month"
                >
                  &larr; Prev
                </button>
                <button
                  onClick={handleNextMonth}
                  className="px-2.5 py-1 rounded-lg text-xs font-bold text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800/60 transition cursor-pointer"
                  title="Next Month"
                >
                  Next &rarr;
                </button>
              </div>

              <button
                onClick={() => handleOpenMonthlyReport(selectedLlmProvider, true)}
                className="glass-btn-primary flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-slate-950 font-bold transition text-xs cursor-pointer active:scale-95"
                title="Send prompt to LLM to run full monthly predictions"
              >
                <Sparkles className="w-3.5 h-3.5 fill-current" />
                <span>Send Prompt to LLM</span>
              </button>
            </div>
          </div>

          {/* Full Page In-App Fitting Report View (Properly fitted, natural browser scroll to end) */}
          <AudioVoiceInspector
            isOpen={true}
            inlineView={true}
            onClose={() => setViewMode('grid')}
            context={inspectorHouseContext}
            activeProvider={selectedLlmProvider}
            runTriggerTimestamp={reportAutoRunTimestamp}
            onChangeProvider={(newProv) => {
              setSelectedLlmProvider(newProv);
              try {
                localStorage.setItem('astro_llm_provider', newProv);
              } catch {}
              setInspectorHouseContext(prev => prev ? { ...prev, preferredLlmProvider: newProv } : prev);
            }}
          />
        </div>
      ) : (
        <>
          {/* Active Graha Drishti Raycasting Status Bar */}
          {activeRaycast ? (
        <div className="glass-panel bg-gradient-to-r from-purple-500/15 via-transparent to-indigo-500/15 border-purple-500/40 rounded-xl p-3.5 text-xs flex flex-wrap items-center justify-between gap-3 animate-in fade-in duration-200">
          <div className="flex items-center gap-2.5">
            <span className="p-1.5 rounded-lg bg-purple-500/20 text-purple-700 dark:text-purple-300">
              <Sparkles className="w-4 h-4 animate-pulse" />
            </span>
            <div>
              <span className="font-bold text-slate-900 dark:text-white text-sm">
                Graha Drishti Active: {activeRaycast.layer === 'natal' ? 'Natal' : 'Transit'} {activeRaycast.name}
              </span>
              <span className="text-slate-700 dark:text-slate-300 ml-2">
                in {activeRaycast.sourceSignName} &rarr; illuminating {activeRaycast.aspectTargets.length} target houses
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              {activeRaycast.aspectTargets.map(tgt => {
                const sDef = SOUTH_INDIAN_SIGNS.find(s => s.index === tgt.targetSignIndex);
                const hNum = ((tgt.targetSignIndex - natalLagnaIdx + 12) % 12) + 1;
                return (
                  <span
                    key={tgt.targetSignIndex}
                    className="px-2 py-0.5 rounded bg-purple-500/15 border border-purple-400/40 text-purple-900 dark:text-purple-200 font-mono text-[11px]"
                  >
                    H{hNum} ({sDef?.tamil} - {tgt.aspectType})
                  </span>
                );
              })}
            </div>
            <button
              onClick={() => setActiveRaycast(null)}
              className="glass-control p-1 rounded-lg text-slate-700 dark:text-slate-300 transition cursor-pointer"
              title="Clear Drishti"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      ) : (
        <div
          className={`glass-subpanel rounded-xl px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 transition ${
            isMicroPdFocus
              ? 'bg-amber-500/10 border-amber-500/50 text-amber-900 dark:text-amber-200 shadow-md'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <span className="flex items-center gap-2">
            {isMicroPdFocus ? (
              <>
                <Zap className="w-4 h-4 text-amber-600 dark:text-amber-400 animate-pulse" />
                <span>
                  <strong>PD Micro Focus Active:</strong> Spotlight on houses governed by{' '}
                  <strong className="text-amber-800 dark:text-amber-300 underline underline-offset-2">
                    {activeDashaHierarchy.pratyantardasha}
                  </strong>{' '}
                  (Rulership, Occupation &amp; Drishti). Other houses are kept aside with details intact.
                </span>
              </>
            ) : (
              <>
                <Info className="w-4 h-4 text-slate-500" />
                <span>
                  Select any planet badge (e.g. <strong>Saturn</strong>, <strong>Jupiter</strong>, or <strong>Mars</strong>) to raycast and highlight its aspected houses (Graha Drishti).
                </span>
              </>
            )}
          </span>
          <div className="flex items-center gap-2.5 text-[11px]">
            <span className="glass-control flex items-center gap-1.5 px-2 py-0.5 rounded text-slate-700 dark:text-slate-300">
              <span className="w-2 h-2 rounded-full bg-slate-500 dark:bg-slate-400" />
              Grey = Natal Birth (Fixed / Non-changeable)
            </span>
            <span className="flex items-center gap-1.5 px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-900 dark:text-amber-300 font-medium">
              <span className="w-2 h-2 rounded-full bg-amber-500 dark:bg-amber-400" />
              Yellow [Tr] = Gochara Transit ({MONTH_NAMES[selectedMonth]} {selectedYear})
            </span>
          </div>
        </div>
      )}

      {/* SUCCESS CONFIRMATION BANNER */}
      {saveSuccessMsg && (
        <div className="bg-emerald-500 text-slate-950 font-bold text-xs px-4 py-2.5 rounded-xl shadow-lg flex items-center justify-between animate-in fade-in slide-in-from-top-2 duration-200">
          <span className="flex items-center gap-2">
            <Check className="w-4 h-4 text-slate-950" />
            {saveSuccessMsg}
          </span>
          <button onClick={() => setSaveSuccessMsg(null)} className="p-1 hover:bg-emerald-600 rounded">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* UNLOCKED / STAGED CHANGES BANNER: INGESTION ACTION */}
      {hasStagedChanges && (
        <div className="glass-panel bg-gradient-to-r from-amber-500/15 via-transparent to-amber-500/15 border-2 border-amber-400 rounded-xl p-3.5 sm:p-4 text-xs shadow-2xl flex flex-wrap items-center justify-between gap-3 animate-in fade-in duration-200">
          <div className="flex items-center gap-3">
            <span className="p-2 rounded-lg bg-amber-500/20 text-amber-700 dark:text-amber-300">
              <Move className="w-5 h-5 text-amber-600 dark:text-amber-400 animate-pulse" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-slate-900 dark:text-white text-sm">
                  ✏️ Transit Graha Placements Adjusted ({Object.keys(stagedOverrides || {}).length} modified)
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-400 text-slate-950">
                  Staged &bull; Needs Ingestion
                </span>
              </div>
              <p className="text-slate-700 dark:text-slate-300 mt-1">
                You repositioned planets on the chart for <strong className="text-amber-800 dark:text-amber-300">{MONTH_NAMES[selectedMonth]} {selectedYear}</strong>. Click <strong className="text-amber-800 dark:text-amber-400">"Ingest / Inject to Chart"</strong> to lock these placements, update all Gocharam aspects, and override the default cache!
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              onClick={handleIngestCustomPlacements}
              className="glass-btn-primary flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-extrabold text-slate-950 transition transform active:scale-95 cursor-pointer"
              title="Save & lock these custom placements to chart and override calculation cache"
            >
              <Download className="w-4 h-4" />
              <span>📥 Ingest / Inject to Chart</span>
            </button>
            <button
              onClick={() => setStagedOverrides(null)}
              className="glass-control px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 transition cursor-pointer"
              title="Discard staged adjustments"
            >
              ↺ Discard
            </button>
          </div>
        </div>
      )}

      {/* SAVED CUSTOM INGESTION ACTIVE BANNER */}
      {!hasStagedChanges && isCustomIngested && (
        <div className="glass-subpanel bg-emerald-500/10 border-emerald-500/50 rounded-xl px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-3 text-emerald-900 dark:text-emerald-200 shadow-md">
          <span className="flex items-center gap-2 font-medium">
            <Check className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <span>
              <strong>✓ Custom Chart Ingestion Active:</strong> Transits for <strong className="text-emerald-800 dark:text-emerald-300">{MONTH_NAMES[selectedMonth]} {selectedYear}</strong> are currently loaded directly from your chart customizations ({Object.keys(savedOverrides).length} planets overridden). All aspects, activations, and voice inspector use your chart.
            </span>
          </span>
          <button
            onClick={handleResetCustomPlacements}
            className="px-3 py-1 rounded-lg text-[11px] font-bold bg-emerald-500/20 hover:bg-emerald-500 text-emerald-900 dark:text-emerald-300 hover:text-slate-950 border border-emerald-500/40 transition shrink-0 cursor-pointer"
            title="Reset this month's transit back to standard astronomical ephemeris"
          >
            ↺ Reset to Ephemeris
          </button>
        </div>
      )}

      {/* SECTION 2: ANIMATED TIMELINE 12-HOUSE MATRIX */}
      <div className="glass-panel rounded-2xl overflow-visible transition-all relative z-20">
        <div
          onClick={() => setExpandTransitChart(!expandTransitChart)}
          className={`glass-header-slab p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3 cursor-pointer border-b border-slate-300/60 dark:border-white/10 select-none ${
            expandTransitChart ? 'rounded-t-2xl' : 'rounded-2xl'
          }`}
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-500/35 flex items-center justify-center text-cyan-700 dark:text-cyan-400 font-bold shadow-inner">
              <Compass className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h3 className="text-base font-bold text-slate-900 dark:text-white tracking-tight">
                  Timeline
                </h3>
                <span className="text-[11px] font-mono tabular-nums font-bold text-amber-800 dark:text-amber-300">
                  {MONTH_NAMES[selectedMonth]} {selectedDay}, {selectedYear}
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedHouseBubble(null);
                    setActivePickerGraha(null);
                    setShowMoonScheduleModal(prev => !prev);
                  }}
                  className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-0.5 rounded-lg border transition cursor-pointer shadow-sm ${
                    activeMoonPhase.phase === 'Waxing'
                      ? 'bg-white text-slate-950 border-slate-300 hover:bg-slate-50'
                      : 'bg-zinc-950 text-white border-zinc-700 hover:bg-zinc-900'
                  }`}
                  title="Click to view Moon's current, next coming days, and past previous days in this month"
                >
                  <LunarPhaseGlyph phase={activeMoonPhase.phase} size={13} animated={true} />
                  <span>
                    {activeMoonPhase.phase} Moon ({activeMoonPhase.illuminationPct}%)
                  </span>
                </button>
                {isCustomIngested && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-500/40">
                    Custom Ingested
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                Click any house to view planets, stars, natal-star crossings &amp; 5-graha timeline; click any planet for Graha Drishti.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5" onClick={(e) => e.stopPropagation()}>
            {expandTransitChart && (
              <div className="hidden sm:flex items-center gap-2 text-xs">
                <span className="glass-control flex items-center gap-1.5 px-2 py-0.5 rounded text-slate-700 dark:text-slate-300">
                  <span className="w-2 h-2 rounded-full bg-slate-500 dark:bg-slate-400" />
                  Natal
                </span>
                <span className="flex items-center gap-1.5 px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-800 dark:text-amber-300">
                  <span className="w-2 h-2 rounded-full bg-amber-500 dark:bg-amber-400" />
                  Transit
                </span>
              </div>
            )}
            <button
              onClick={() => setExpandTransitChart(!expandTransitChart)}
              className="glass-control p-1.5 rounded-lg text-slate-700 dark:text-slate-300 transition cursor-pointer"
              title={expandTransitChart ? "Minimize Timeline" : "Expand Timeline"}
            >
              {expandTransitChart ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {expandTransitChart && (
          <div className="p-3 sm:p-4 overflow-visible">
            <div className="glass-chart-grid grid grid-cols-4 grid-rows-4 gap-1.5 sm:gap-2 aspect-square max-w-[650px] mx-auto p-1.5 sm:p-2.5 rounded-2xl overflow-visible relative">
          {[0, 1, 2, 3].map(rowIdx =>
            [0, 1, 2, 3].map(colIdx => {
              // Center 2x2 hollow container: Live Lunar & Inner Graha Telemetry Compass
              if ((rowIdx === 1 || rowIdx === 2) && (colIdx === 1 || colIdx === 2)) {
                if (rowIdx === 1 && colIdx === 1) {
                  const moonLive = transitPlacements.find(t => t.graha_key === 'Moon');
                  const innerKeys = ['Mercury', 'Mars', 'Venus'] as const;
                  return (
                    <div
                      key={`center-${rowIdx}-${colIdx}`}
                      className="glass-subpanel col-span-2 row-span-2 rounded-xl border-2 border-slate-300/60 dark:border-slate-700/70 p-2 sm:p-2.5 flex items-center justify-center"
                    >
                      <div className="w-full h-full rounded-lg border border-slate-300/50 dark:border-slate-700/60 bg-white/55 dark:bg-slate-950/60 shadow-inner p-2 sm:p-2.5 flex flex-col justify-between gap-1.5">
                        <div className="flex items-center justify-between gap-1 border-b border-slate-300/50 dark:border-white/10 pb-1">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                            Live Graha Spotlight
                          </span>
                          <span className="text-[10px] font-mono tabular-nums font-bold text-amber-800 dark:text-amber-300">
                            {MONTH_NAMES[selectedMonth].slice(0, 3)} {selectedDay}, {selectedYear}
                          </span>
                        </div>

                        {moonLive && (() => {
                          const isWaxingNow = activeMoonPhase.phase === 'Waxing';
                          const moonStarLordCode = getTwoLetterLordCode(
                            moonLive.graha_pada_chara.nakshatra_lord ||
                              getNakshatraLordByName(moonLive.graha_pada_chara.nakshatra_name)
                          );
                          return (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedHouseBubble(null);
                                setActivePickerGraha(null);
                                setShowMoonScheduleModal(prev => !prev);
                              }}
                              className={`w-full text-left rounded-lg px-2 py-1.5 border transition cursor-pointer shadow-sm ${
                                isWaxingNow
                                  ? 'bg-white text-slate-950 border-slate-300 hover:bg-slate-50'
                                  : 'bg-zinc-950 text-white border-zinc-700 hover:bg-zinc-900'
                              }`}
                              title="Click to view Moon's monthly schedule (current, next coming days, and past previous days)"
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span
                                  className={`flex items-center gap-1.5 text-[10.5px] font-extrabold ${
                                    isWaxingNow ? 'text-slate-950' : 'text-white'
                                  }`}
                                >
                                  <LunarPhaseGlyph phase={activeMoonPhase.phase} size={14} animated={true} />
                                  <span>Moon · {activeMoonPhase.phase}</span>
                                </span>
                                <span
                                  className={`text-[9.5px] font-mono tabular-nums font-bold ${
                                    isWaxingNow ? 'text-slate-800' : 'text-zinc-200'
                                  }`}
                                >
                                  H{moonLive.relative_to_natal_lagna.house_number} {moonLive.transit_rashi_name.split(' ')[0]}
                                </span>
                              </div>
                              <div
                                className={`text-[9.5px] flex items-center justify-between gap-1 mt-0.5 ${
                                  isWaxingNow ? 'text-slate-700' : 'text-zinc-300'
                                }`}
                              >
                                <span className="truncate font-semibold">
                                  ★ {moonLive.graha_pada_chara.nakshatra_name} P{moonLive.graha_pada_chara.pada} {moonStarLordCode}
                                </span>
                                <span className="font-mono tabular-nums text-[9px] opacity-85 shrink-0">
                                  {activeMoonPhase.paksha.split(' ')[0]} · {activeMoonPhase.illuminationPct}%
                                </span>
                              </div>
                            </button>
                          );
                        })()}

                        <div className="space-y-1 flex-1 flex flex-col justify-center">
                          {innerKeys.map((gKey) => {
                            const tp = transitPlacements.find(t => t.graha_key === gKey);
                            if (!tp) return null;
                            const starLordCode = getTwoLetterLordCode(
                              tp.graha_pada_chara.nakshatra_lord ||
                                getNakshatraLordByName(tp.graha_pada_chara.nakshatra_name)
                            );
                            const dotClass =
                              gKey === 'Mercury'
                                ? 'bg-emerald-500'
                                : gKey === 'Mars'
                                ? 'bg-rose-500'
                                : 'bg-pink-500';
                            const labelColor =
                              gKey === 'Mercury'
                                ? 'text-emerald-800 dark:text-emerald-300'
                                : gKey === 'Mars'
                                ? 'text-rose-800 dark:text-rose-300'
                                : 'text-pink-800 dark:text-pink-300';
                            return (
                              <button
                                key={`center-${gKey}`}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handlePlanetClick(e, gKey, tp.transit_rashi_index, tp.transit_rashi_name, 'transit');
                                }}
                                className="w-full text-left glass-control rounded-md px-2 py-1 flex items-center justify-between gap-1.5 hover:border-amber-400/70 transition cursor-pointer"
                                title={`Click to highlight ${gKey}'s Drishti aspects`}
                              >
                                <span className={`flex items-center gap-1.5 text-[10px] font-bold ${labelColor} shrink-0`}>
                                  <span className={`w-2 h-2 rounded-full ${dotClass} graha-beacon-pulse`} />
                                  <span>{PLANET_ICONS[gKey]?.symbol} {gKey}</span>
                                </span>
                                <span className="text-[9.5px] text-slate-800 dark:text-slate-200 truncate font-medium">
                                  H{tp.relative_to_natal_lagna.house_number} {tp.transit_rashi_name.split(' ')[0]} · ★ {tp.graha_pada_chara.nakshatra_name} P{tp.graha_pada_chara.pada} {starLordCode}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  );
                }
                return null;
              }

              // Perimeter sign cell
              const signDef = SOUTH_INDIAN_SIGNS.find(s => s.r === rowIdx && s.c === colIdx);
              if (!signDef) return null;

              // Calculate relative house from birth Lagna
              const houseNum = ((signDef.index - natalLagnaIdx + 12) % 12) + 1;
              const houseFromMoon = ((signDef.index - natalRashiIdx + 12) % 12) + 1;
              const isLagnaHouse = houseNum === 1;

              // Find Natal Occupants in this sign
              const natalOccupants = natalD1Placements.filter(p => {
                const norm = p.rashi_name.toLowerCase();
                const signNorm = signDef.eng.toLowerCase();
                return signNorm.includes(norm) || norm.includes(signDef.tamil);
              });

              // Find Active Transit Occupants in this sign for selected day ONLY
              const currentTransitsInSign = transitPlacements.filter(
                tp => tp.transit_rashi_index === signDef.index
              );

              // Moon exclusivity & inner-graha exclusivity: Moon, Mercury, Mars, Venus render ONLY in their active date house
              const moonTransitInSign = currentTransitsInSign.find(t => t.graha_key === 'Moon');
              const hasMercuryNow = currentTransitsInSign.some(t => t.graha_key === 'Mercury');
              const hasMarsNow = currentTransitsInSign.some(t => t.graha_key === 'Mars');
              const hasVenusNow = currentTransitsInSign.some(t => t.graha_key === 'Venus');
              const hasInnerGrahaNow = hasMercuryNow || hasMarsNow || hasVenusNow;

              // Outer/solar monthly visits for cell strips (exclude Moon, Mercury, Mars, Venus)
              const exclusiveKeys = new Set(['Moon', 'Mercury', 'Mars', 'Venus']);
              const monthlyVisitsForSign = monthlyGrahaSpans.filter(
                span =>
                  span.sign_index === signDef.index &&
                  !exclusiveKeys.has(span.graha_key) &&
                  !currentTransitsInSign.some(t => t.graha_key === span.graha_key)
              );

              // Aspect Info for this cell if raycasting
              const aspectInfo = getAspectInfoForSign(signDef.index);
              const isAspectSource = activeRaycast?.sourceSignIndex === signDef.index;
              const isAspectedTarget = !!aspectInfo && !isAspectSource;

              // PD Lord Activation
              const isPdLordRulership = pdLordOwnedSigns.includes(signDef.index);
              const pdLordShort = activeDashaHierarchy.pratyantardasha.split(' ')[0].toLowerCase();
              const isPdLordOccupied =
                natalOccupants.some(p => p.body_name.toLowerCase().includes(pdLordShort)) ||
                currentTransitsInSign.some(p => p.graha_key.toLowerCase().includes(pdLordShort));
              const isPdLordAspected = pdLordTransitAspectTargets.includes(signDef.index);
              const isPdLordFocus = isPdLordRulership || isPdLordOccupied || isPdLordAspected;

              // Event Activation Result for this house
              const houseActivation = houseActivations.find(ha => ha.signIndex === signDef.index);
              const isEventEmitting = !!houseActivation?.isEventActive;

              // PD Micro-Focus Slider States
              const isSpotlighted = isMicroPdFocus && isPdLordFocus;
              const isKeptAside = isMicroPdFocus && !isPdLordFocus && !isAspectSource && !isAspectedTarget;
              const isDropTarget = dropTargetSign === signDef.index;
              const isBubbleActiveHere = selectedHouseBubble === signDef.index;

              let cellStyle = 'timeline-house-card relative rounded-xl p-1.5 sm:p-2 flex flex-col justify-between cursor-pointer ';
              if (isBubbleActiveHere) {
                cellStyle += 'z-40 ';
              }
              if (isDropTarget) {
                cellStyle += 'glass-chart-cell border-emerald-500 bg-emerald-500/20 ring-4 ring-emerald-400/80 shadow-2xl scale-[1.02] z-20';
              } else if (isKeptAside) {
                cellStyle += 'glass-chart-cell opacity-35 hover:opacity-100';
              } else if (moonTransitInSign) {
                cellStyle += activeMoonPhase.phase === 'Waxing'
                  ? 'glass-chart-cell timeline-house-active-breathe border-white bg-white/30 dark:bg-white/15 ring-2 ring-white/85 shadow-lg'
                  : 'glass-chart-cell timeline-house-active-breathe border-zinc-900 dark:border-zinc-500 bg-zinc-950/20 dark:bg-black/55 ring-2 ring-zinc-900/75 dark:ring-zinc-400/60 shadow-lg';
              } else if (isSpotlighted) {
                cellStyle += 'glass-chart-cell timeline-house-active-breathe border-amber-400 bg-amber-500/15 ring-2 ring-amber-400/90 shadow-xl';
              } else if (isAspectedTarget) {
                cellStyle += 'glass-chart-cell timeline-house-active-breathe border-purple-500/80 bg-purple-500/15 ring-2 ring-purple-500/40 shadow-lg';
              } else if (isAspectSource) {
                cellStyle += 'glass-chart-cell border-amber-400 bg-amber-500/15 ring-2 ring-amber-400/40';
              } else if (hasInnerGrahaNow) {
                cellStyle += 'glass-chart-cell timeline-house-active-breathe border-cyan-500/60 dark:border-cyan-400/50 ring-1 ring-cyan-400/40 shadow-md';
              } else if (isEventEmitting) {
                cellStyle += 'glass-chart-cell timeline-house-active-breathe border-amber-400 bg-amber-500/12 ring-2 ring-amber-400/75 shadow-lg';
              } else if (isPdLordFocus) {
                cellStyle += 'glass-chart-cell border-amber-500/70 bg-amber-500/10 ring-1 ring-amber-400/40 shadow-md';
              } else if (isLagnaHouse) {
                cellStyle += 'glass-chart-cell-lagna';
              } else {
                cellStyle += 'glass-chart-cell';
              }

              // Smart 3D Bubble position helpers (avoid viewport & grid clipping)
              const bubbleVerticalClass = rowIdx <= 1 ? 'top-full mt-2' : 'bottom-full mb-2';
              const bubbleHorizClass =
                colIdx === 0
                  ? 'left-0'
                  : colIdx === 3
                  ? 'right-0'
                  : 'left-1/2 -translate-x-1/2';
              const caretClass =
                rowIdx <= 1
                  ? `-top-2 ${colIdx === 0 ? 'left-6' : colIdx === 3 ? 'right-6' : 'left-1/2 -translate-x-1/2'} border-l border-t`
                  : `-bottom-2 ${colIdx === 0 ? 'left-6' : colIdx === 3 ? 'right-6' : 'left-1/2 -translate-x-1/2'} border-r border-b`;

              return (
                <div
                  key={`cell-${rowIdx}-${colIdx}`}
                  className={cellStyle}
                  onClick={(e) => {
                    e.stopPropagation();
                    setActivePickerGraha(null);
                    setSelectedHouseBubble(prev => (prev === signDef.index ? null : signDef.index));
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dropTargetSign !== signDef.index) {
                      setDropTargetSign(signDef.index);
                    }
                  }}
                  onDragLeave={() => {
                    if (dropTargetSign === signDef.index) {
                      setDropTargetSign(null);
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const graha = e.dataTransfer.getData('text/plain') || draggedGraha;
                    if (graha) {
                      handleMoveGraha(graha, signDef.index);
                    }
                    setDropTargetSign(null);
                    setDraggedGraha(null);
                  }}
                >
                  {/* CELL HEADER */}
                  <div className="flex items-center justify-between gap-1 leading-none pb-1 border-b border-slate-300/60 dark:border-white/10">
                    <div className="flex items-center gap-1 min-w-0">
                      <span className="text-xs sm:text-sm select-none" title={signDef.eng}>
                        {signDef.icon}
                      </span>
                      <div className="flex flex-col min-w-0">
                        <span className="text-[10px] sm:text-[11px] font-bold text-slate-900 dark:text-slate-100 truncate">
                          {signDef.tamil}
                        </span>
                        <span className="text-[8px] text-slate-500 font-mono hidden sm:inline">
                          {signDef.eng.split(' ')[0]}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {moonTransitInSign && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedHouseBubble(null);
                            setActivePickerGraha(null);
                            setShowMoonScheduleModal(prev => !prev);
                          }}
                          className={`inline-flex items-center gap-0.5 text-[8px] font-extrabold px-1.5 py-0.5 rounded border transition cursor-pointer shadow-sm ${
                            activeMoonPhase.phase === 'Waxing'
                              ? 'bg-white text-slate-950 border-slate-300 hover:bg-slate-50'
                              : 'bg-zinc-950 text-white border-zinc-700 hover:bg-zinc-900'
                          }`}
                          title="Click to view Moon's monthly progression (next coming & past previous days)"
                        >
                          <LunarPhaseGlyph phase={activeMoonPhase.phase} size={10} animated={true} />
                          <span className="hidden sm:inline">{activeMoonPhase.phase}</span>
                        </button>
                      )}
                      {hasInnerGrahaNow && (
                        <span className="flex items-center gap-0.5">
                          {hasMercuryNow && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 graha-beacon-pulse" />}
                          {hasMarsNow && <span className="w-1.5 h-1.5 rounded-full bg-rose-500 graha-beacon-pulse" />}
                          {hasVenusNow && <span className="w-1.5 h-1.5 rounded-full bg-pink-500 graha-beacon-pulse" />}
                        </span>
                      )}
                      {isLagnaHouse && !moonTransitInSign && (
                        <span className="text-[8.5px] font-bold px-1 py-0.2 rounded bg-cyan-500/20 text-cyan-800 dark:text-cyan-300 border border-cyan-500/35">
                          Lag
                        </span>
                      )}
                      {isSpotlighted && (
                        <span className="text-[8.5px] font-extrabold px-1 py-0.2 rounded bg-amber-400 text-slate-950 shadow flex items-center gap-0.5">
                          <Zap className="w-2 h-2 text-slate-950 fill-current" />
                          PD
                        </span>
                      )}
                      {!isSpotlighted && isEventEmitting && (
                        <span className="text-[8.5px] font-extrabold px-1 py-0.2 rounded bg-amber-500 text-slate-950 shadow-sm flex items-center gap-0.5">
                          <Sparkles className="w-2 h-2 text-slate-950" />
                          {houseActivation?.totalScore}
                        </span>
                      )}
                      <span
                        className={`text-[9.5px] sm:text-[10px] font-bold px-1 py-0.2 rounded tabular-nums ${
                          isLagnaHouse
                            ? 'bg-cyan-500 text-slate-950 font-extrabold'
                            : isAspectedTarget
                            ? 'bg-purple-600 text-white shadow-sm'
                            : isSpotlighted || isEventEmitting
                            ? 'bg-amber-400 text-slate-950 font-extrabold'
                            : isPdLordFocus
                            ? 'bg-amber-500 text-slate-950 font-bold'
                            : 'glass-control text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        H{houseNum}
                      </span>
                    </div>
                  </div>

                  {/* Aspected Target Notification Badge */}
                  {isAspectedTarget && (
                    <div className="mt-0.5 px-1 py-0.2 rounded bg-purple-500/20 border border-purple-500/40 text-[8.5px] text-purple-900 dark:text-purple-200 font-bold flex items-center justify-between">
                      <span className="flex items-center gap-1">
                        <Target className="w-2 h-2 text-purple-700 dark:text-purple-300" />
                        {aspectInfo?.aspectType}
                      </span>
                    </div>
                  )}

                  {/* DUAL LAYER PLANETARY BADGES (Clicking any Graha toggles Drishti ONLY — NO bubble) */}
                  <div className="my-auto py-0.5 space-y-0.5 overflow-y-auto max-h-[85px] sm:max-h-[96px] pr-0.5">
                    {natalOccupants.map(natalP => {
                      const isSelected =
                        activeRaycast?.layer === 'natal' &&
                        activeRaycast?.name === natalP.body_name &&
                        activeRaycast?.sourceSignIndex === signDef.index;

                      return (
                        <button
                          key={`natal-${natalP.body_name}`}
                          onClick={e => {
                            e.stopPropagation();
                            handlePlanetClick(e, natalP.body_name, signDef.index, signDef.eng, 'natal');
                          }}
                          className={`w-full text-left text-[9px] sm:text-[9.5px] font-medium px-1 py-0.2 rounded flex items-center justify-between transition group cursor-pointer ${
                            isSelected
                              ? 'bg-slate-900 dark:bg-slate-200 text-white dark:text-slate-950 font-bold ring-2 ring-slate-400 shadow-md'
                              : natalP.body_name === 'Lagna'
                              ? 'glass-control text-slate-900 dark:text-slate-100 border-slate-400/60 dark:border-slate-500/60 font-semibold'
                              : 'glass-control text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                          }`}
                        >
                          <span className="flex items-center gap-1 truncate">
                            <span className="text-[10px] text-slate-500 dark:text-slate-400">●</span>
                            <span className="truncate">{natalP.body_name}</span>
                          </span>
                          <span className="text-[9px] opacity-80 font-mono tabular-nums ml-1">
                            {natalP.is_retrograde && (
                              <span className="text-rose-700 dark:text-rose-400 mr-1">(R)</span>
                            )}
                            {natalP.degree_sputa ? natalP.degree_sputa.split(' ')[0] : ''}
                          </span>
                        </button>
                      );
                    })}

                    {currentTransitsInSign.map(transitP => {
                      const isSelected =
                        activeRaycast?.layer === 'transit' &&
                        activeRaycast?.name === transitP.graha_key &&
                        activeRaycast?.sourceSignIndex === signDef.index;
                      const isCustom = (transitP as any).is_custom_user_adjusted;
                      const isMoonHere = transitP.graha_key === 'Moon';
                      const isHighlightedInner =
                        transitP.graha_key === 'Mercury' ||
                        transitP.graha_key === 'Mars' ||
                        transitP.graha_key === 'Venus';

                      return (
                        <div
                          key={`transit-${transitP.graha_key}`}
                          className="relative group"
                        >
                          <div
                            draggable={true}
                            onDragStart={(e) => {
                              e.stopPropagation();
                              e.dataTransfer.setData('text/plain', transitP.graha_key);
                              e.dataTransfer.effectAllowed = 'move';
                              setDraggedGraha(transitP.graha_key);
                            }}
                            onDragEnd={() => {
                              setDraggedGraha(null);
                              setDropTargetSign(null);
                            }}
                            onClick={e => {
                              e.stopPropagation();
                              handlePlanetClick(e, transitP.graha_key, signDef.index, signDef.eng, 'transit');
                            }}
                            className={`w-full text-left text-[9px] sm:text-[9.5px] font-bold px-1 py-0.2 rounded flex items-center justify-between transition cursor-grab active:cursor-grabbing select-none ${
                              isSelected
                                ? 'bg-amber-400 text-slate-950 font-extrabold ring-2 ring-amber-300 shadow-md'
                                : isCustom
                                ? 'bg-emerald-500/20 text-emerald-900 dark:text-emerald-300 border border-emerald-500/70 hover:bg-emerald-500/30 shadow-sm'
                                : isMoonHere
                                ? activeMoonPhase.phase === 'Waxing'
                                  ? 'bg-white text-slate-950 border border-slate-300 hover:bg-slate-50 shadow-sm'
                                  : 'bg-zinc-950 text-white border border-zinc-700 hover:bg-zinc-900 shadow-sm'
                                : isHighlightedInner
                                ? 'bg-cyan-500/15 text-slate-950 dark:text-cyan-100 border border-cyan-500/50 hover:bg-cyan-500/25 shadow-sm'
                                : 'bg-amber-500/20 text-amber-900 dark:text-amber-300 border border-amber-500/50 hover:bg-amber-500/30'
                            }`}
                          >
                            <span className="flex items-center gap-1 truncate">
                              <span
                                className={`cursor-grab opacity-60 group-hover:opacity-100 ${
                                  isMoonHere && !isSelected && !isCustom
                                    ? activeMoonPhase.phase === 'Waxing'
                                      ? 'text-slate-600'
                                      : 'text-zinc-400'
                                    : 'text-slate-600 dark:text-slate-400'
                                }`}
                              >
                                <GripVertical className="w-2.5 h-2.5 inline" />
                              </span>
                              {isMoonHere ? (
                                <LunarPhaseGlyph phase={activeMoonPhase.phase} size={12} animated={true} />
                              ) : isHighlightedInner ? (
                                <span
                                  className={`w-1.5 h-1.5 rounded-full graha-beacon-pulse shrink-0 ${
                                    transitP.graha_key === 'Mercury'
                                      ? 'bg-emerald-500'
                                      : transitP.graha_key === 'Mars'
                                      ? 'bg-rose-500'
                                      : 'bg-pink-500'
                                  }`}
                                />
                              ) : (
                                <span className={`text-[8px] px-0.5 rounded font-mono font-bold ${
                                  isCustom ? 'bg-emerald-500/30 text-emerald-900 dark:text-emerald-200' : 'bg-amber-500/30 text-amber-950 dark:text-amber-200'
                                }`}>
                                  {isCustom ? 'C' : 'Tr'}
                                </span>
                              )}
                              <span className="truncate">
                                {transitP.graha_key}
                                {isMoonHere ? ` · ${activeMoonPhase.phase}` : ''}
                              </span>
                            </span>

                            <div className="flex items-center gap-1">
                              <span
                                className={`text-[8.5px] font-mono tabular-nums ${
                                  isMoonHere && !isSelected && !isCustom
                                    ? activeMoonPhase.phase === 'Waxing'
                                      ? 'text-slate-700'
                                      : 'text-zinc-300'
                                    : 'text-amber-900 dark:text-amber-200'
                                }`}
                              >
                                {transitP.is_retrograde && (
                                  <span className="text-rose-700 dark:text-rose-400 mr-0.5">(R)</span>
                                )}
                                {transitP.degree_sputa ? transitP.degree_sputa.split(' ')[0] : ''}
                              </span>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setActivePickerGraha(activePickerGraha === transitP.graha_key ? null : transitP.graha_key);
                                }}
                                className={`p-0.5 rounded hover:bg-amber-400/25 transition cursor-pointer ${
                                  isMoonHere && !isSelected && !isCustom
                                    ? activeMoonPhase.phase === 'Waxing'
                                      ? 'text-slate-600 hover:text-slate-950'
                                      : 'text-zinc-400 hover:text-white'
                                    : 'text-slate-600 dark:text-slate-400 hover:text-amber-900 dark:hover:text-amber-300'
                                }`}
                                title={`Move ${transitP.graha_key} to a different sign`}
                              >
                                <Move className="w-2.5 h-2.5" />
                              </button>
                            </div>
                          </div>

                          {activePickerGraha === transitP.graha_key && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="glass-panel absolute left-0 top-full mt-1 z-50 rounded-xl p-2 shadow-2xl w-48 text-left space-y-1 animate-in fade-in zoom-in-95"
                            >
                              <div className="flex items-center justify-between text-[10px] font-bold text-slate-800 dark:text-slate-200 pb-1 border-b border-slate-300/60 dark:border-white/10">
                                <span>Move {transitP.graha_key} to:</span>
                                <button
                                  onClick={() => setActivePickerGraha(null)}
                                  className="text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                                >
                                  &times;
                                </button>
                              </div>
                              <div className="grid grid-cols-2 gap-1 max-h-36 overflow-y-auto">
                                {SOUTH_INDIAN_SIGNS.map(s => (
                                  <button
                                    key={s.index}
                                    type="button"
                                    onClick={() => {
                                      handleMoveGraha(transitP.graha_key, s.index);
                                      setActivePickerGraha(null);
                                    }}
                                    className={`px-1.5 py-1 text-[9px] rounded font-semibold text-left truncate transition cursor-pointer ${
                                      s.index === signDef.index
                                        ? 'glass-btn-primary text-slate-950 font-bold'
                                        : 'glass-control text-slate-800 dark:text-slate-300'
                                    }`}
                                  >
                                    {s.icon} {s.tamil}
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {monthlyVisitsForSign.map(span => (
                      <button
                        key={`span-${span.graha_key}-${span.start_day}`}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedDay(span.start_day);
                        }}
                        className={`w-full text-left text-[8.5px] sm:text-[9px] font-bold px-1 py-0.5 rounded border flex items-center justify-between transition cursor-pointer shadow-sm ${
                          span.is_exalted
                            ? 'bg-amber-500/20 border-amber-500/70 text-amber-900 dark:text-amber-200 hover:border-amber-400 hover:bg-amber-500/30 ring-1 ring-amber-500/30'
                            : 'glass-control text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <span className="flex items-center gap-1 truncate">
                          <span className="text-amber-600 dark:text-amber-400 text-[9px]">{span.is_exalted ? '★' : '•'}</span>
                          <span className="font-extrabold text-amber-800 dark:text-amber-300">{span.graha_key}</span>
                          <span className="text-[8px] opacity-85 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                            ({MONTH_NAMES[selectedMonth].slice(0, 3)} {span.start_day}–{span.end_day})
                          </span>
                        </span>
                      </button>
                    ))}

                    {natalOccupants.length === 0 && currentTransitsInSign.length === 0 && monthlyVisitsForSign.length === 0 && (
                      <div className="text-[9px] text-slate-400 dark:text-slate-600 italic text-center py-1">
                        Click for timeline
                      </div>
                    )}
                  </div>

                  {/* CELL FOOTER */}
                  <div className="pt-0.5 border-t border-slate-300/60 dark:border-white/10 flex items-center justify-between text-[8px] sm:text-[8.5px] text-slate-600 dark:text-slate-400">
                    <span className="truncate">Lord: {signDef.lord.split(' ')[0]}</span>
                    <span className="text-slate-500">{signDef.symbol}</span>
                  </div>

                  {/* HOUSE-CLICK-ONLY 3D SPEECH BUBBLE POPOVER */}
                  {isBubbleActiveHere && !activePickerGraha && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className={`bubble-3d-surface absolute ${bubbleVerticalClass} ${bubbleHorizClass} z-50 w-[330px] sm:w-[415px] rounded-2xl p-3.5 text-left text-slate-900 dark:text-slate-100 cursor-default`}
                    >
                      {/* 3D Bubble Caret Tail */}
                      <span
                        aria-hidden="true"
                        className={`absolute w-3.5 h-3.5 rotate-45 bg-slate-100 dark:bg-slate-900 border-slate-300/80 dark:border-sky-300/30 ${caretClass}`}
                      />

                      <div className="space-y-2.5 text-[11px] max-h-[440px] overflow-y-auto pr-0.5">
                        {/* Bubble Header */}
                        <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-300/60 dark:border-white/10">
                          <div>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-sm">{signDef.icon}</span>
                              <span className="font-extrabold text-xs text-slate-950 dark:text-white">
                                House H{houseNum} · {signDef.eng.split(' ')[0]} ({signDef.tamil})
                              </span>
                            </div>
                            <p className="text-[10.5px] text-slate-600 dark:text-slate-300 mt-0.5">
                              M{houseFromMoon} from Janma Rashi · Lord: <strong>{signDef.lord.split(' ')[0]}</strong> · {MONTH_NAMES[selectedMonth].slice(0, 3)} {selectedDay}, {selectedYear}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setSelectedHouseBubble(null)}
                            className="p-1 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800/80 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                            title="Close bubble"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {/* SITTING PLANETS IN THIS HOUSE RIGHT NOW + STAY TIMELINE & STARS PASSED THROUGH */}
                        <div className="space-y-2">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            Currently Sitting in H{houseNum} ({MONTH_NAMES[selectedMonth].slice(0, 3)} {selectedDay}, {selectedYear})
                          </div>

                          {selectedHouseSittingTimeline && selectedHouseSittingTimeline.length > 0 ? (
                            <div className="space-y-2">
                              {selectedHouseSittingTimeline.map(item => {
                                const durationLabel =
                                  item.stayDurationDays >= 60
                                    ? `${Math.round(item.stayDurationDays / 30)} mo (${item.stayDurationDays}d)`
                                    : `${item.stayDurationDays}d`;

                                return (
                                  <div
                                    key={`sitting-${item.grahaKey}`}
                                    className="rounded-xl p-2.5 bg-amber-500/10 border border-amber-400/50 space-y-1.5"
                                  >
                                    {/* Planet Title + House Stay Timeline */}
                                    <div className="flex items-center justify-between gap-2 flex-wrap">
                                      <span className="flex items-center gap-1.5 font-extrabold text-[11.5px] text-slate-950 dark:text-white">
                                        {item.grahaKey === 'Moon' && item.moonPhase ? (
                                          <LunarPhaseGlyph phase={item.moonPhase} size={14} animated={true} />
                                        ) : (
                                          <span>{PLANET_ICONS[item.grahaKey]?.symbol}</span>
                                        )}
                                        <span>
                                          {item.grahaKey}
                                          {item.grahaKey === 'Moon' && item.moonPhase
                                            ? ` (${item.moonPhase === 'Waxing' ? 'Shukla Paksha' : 'Krishna Paksha'} · ${item.moonPhase} ${item.moonIlluminationPct ?? 0}%)`
                                            : ''}
                                          {item.isRetrograde ? ' (R)' : ''}
                                          {item.motionType === 'Adisara' ? ' (Adisara)' : ''}
                                        </span>
                                      </span>

                                      {item.isCustomMoved ? (
                                        <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-800 dark:text-emerald-200">
                                          Custom Position
                                        </span>
                                      ) : (
                                        <span className="text-[9.5px] font-mono tabular-nums font-bold px-1.5 py-0.5 rounded bg-slate-900/10 dark:bg-white/10 text-slate-800 dark:text-slate-200">
                                          {formatDateRangeCompact(item.stayStartDateStr, item.stayEndDateStr, selectedYear)} · {durationLabel}
                                        </span>
                                      )}
                                    </div>

                                    {/* Currently Residing Star & Star Lord */}
                                    {!item.isCustomMoved && (
                                      <div className="text-[10.5px] text-slate-800 dark:text-slate-200">
                                        Currently in star:{' '}
                                        <strong className="text-amber-900 dark:text-amber-300">
                                          ★ {item.currentStar} P{item.currentPada} {getTwoLetterLordCode(item.currentStarLord)}
                                        </strong>{' '}
                                        <span className="text-slate-600 dark:text-slate-300">
                                          · Ruled by <strong>{item.currentStarLord}</strong>
                                        </span>
                                      </div>
                                    )}

                                    {/* Active Today Natal-Star Match */}
                                    {item.currentMatchedNatalBodies.length > 0 && !item.isCustomMoved && (
                                      <div className="rounded-lg px-2 py-1 bg-amber-400/25 border border-amber-400/70 text-[10px] font-bold text-amber-950 dark:text-amber-100">
                                        ★ Active Today: Passing over Natal {item.currentMatchedNatalBodies.join(' & ')}&apos;s {item.currentStar} star
                                      </div>
                                    )}

                                    {/* All Stars Passed Through During This House Stay */}
                                    {item.starSegments.length > 0 && (
                                      <div className="space-y-1 pt-1 border-t border-amber-400/30">
                                        <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                                          Stars During This Stay in H{houseNum}:
                                        </div>
                                        <div className="space-y-1">
                                          {item.starSegments.map((seg, sIdx) => (
                                            <div
                                              key={`${item.grahaKey}-seg-${sIdx}`}
                                              className={`rounded-lg px-2 py-1 text-[10px] ${
                                                seg.isCurrent
                                                  ? 'bg-slate-900/10 dark:bg-white/15 border border-amber-400/60 font-semibold'
                                                  : 'bg-slate-900/5 dark:bg-white/5'
                                              }`}
                                            >
                                              <div className="flex items-center justify-between gap-2">
                                                <span className="text-slate-900 dark:text-slate-100 truncate">
                                                  <strong>{seg.star}</strong>{' '}
                                                  <span className="text-[9.5px] text-slate-600 dark:text-slate-300">
                                                    ({seg.starLord.split(' ')[0]})
                                                  </span>
                                                  {seg.isCurrent && (
                                                    <span className="ml-1 text-[9px] font-extrabold text-emerald-700 dark:text-emerald-300">
                                                      • Now
                                                    </span>
                                                  )}
                                                </span>
                                                <span className="font-mono tabular-nums text-[9.5px] text-slate-700 dark:text-slate-300 shrink-0">
                                                  {formatDateRangeCompact(seg.startDateStr, seg.endDateStr, selectedYear)}
                                                </span>
                                              </div>
                                              {seg.matchedNatalBodies.length > 0 && (
                                                <div className="text-[9.5px] font-bold text-sky-800 dark:text-sky-300 mt-0.5">
                                                  ↳ Passes over Natal {seg.matchedNatalBodies.join(' & ')}&apos;s {seg.star} star
                                                </div>
                                              )}
                                            </div>
                                          ))}
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          ) : (
                            <div className="rounded-xl px-2.5 py-2 bg-slate-900/5 dark:bg-white/5 text-[10.5px] text-slate-600 dark:text-slate-300">
                              No planets currently sitting in H{houseNum} on {MONTH_NAMES[selectedMonth].slice(0, 3)} {selectedDay}, {selectedYear}.
                            </div>
                          )}
                        </div>

                        {/* NATAL PLANETS & STARS IN THIS HOUSE */}
                        {natalOccupants.length > 0 && (
                          <div className="space-y-1 pt-1 border-t border-slate-300/60 dark:border-white/10">
                            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                              Natal Planets &amp; Stars in H{houseNum}
                            </div>
                            <div className="space-y-1">
                              {natalOccupants.map(np => {
                                const canonicalStar = toCanonicalNakshatraName(np.nakshatra_name);
                                const starLord = getNakshatraLordByName(canonicalStar);
                                return (
                                  <div
                                    key={`hnp-${np.body_name}`}
                                    className="rounded-lg px-2.5 py-1 bg-slate-900/5 dark:bg-white/5 flex items-center justify-between gap-2 text-[10px]"
                                  >
                                    <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                                      Natal {np.body_name}{np.is_retrograde ? ' (R)' : ''}
                                      {np.degree_sputa ? ` · ${np.degree_sputa.split(' ')[0]}` : ''}
                                    </span>
                                    <span className="font-semibold text-sky-800 dark:text-sky-300 shrink-0">
                                      ★ {canonicalStar || np.nakshatra_name || 'Natal'}{np.pada ? ` P${np.pada}` : ''}
                                      {starLord ? ` ${getTwoLetterLordCode(starLord)} (${starLord.split(' ')[0]})` : ''}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        <div className="pt-1 border-t border-slate-300/60 dark:border-white/10 flex items-center justify-between gap-2">
                          <span className="text-[9.5px] text-slate-500 dark:text-slate-400">
                            Click outside or &times; to close
                          </span>
                          <button
                            type="button"
                            onClick={() => handleOpenHouseInspector(signDef.index)}
                            className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500 text-amber-900 dark:text-amber-200 hover:text-slate-950 font-bold text-[10px] border border-amber-500/40 transition cursor-pointer"
                          >
                            Inspect H{houseNum} &rarr;
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* CLICKABLE MOON WAXING/WANING MONTHLY PROGRESSION PANEL */}
        {showMoonScheduleModal && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute inset-2 sm:inset-3 z-50 rounded-2xl bg-slate-50/98 dark:bg-slate-950/98 backdrop-blur-xl border border-slate-300 dark:border-slate-700 shadow-2xl flex flex-col overflow-hidden text-slate-900 dark:text-slate-100"
          >
            {/* Header */}
            <div className="px-3.5 py-2.5 border-b border-slate-300/70 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 bg-slate-100/90 dark:bg-slate-900/90">
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className={`inline-flex items-center gap-1.5 text-[11px] font-extrabold px-2.5 py-1 rounded-lg border shadow-sm ${
                    activeMoonPhase.phase === 'Waxing'
                      ? 'bg-white text-slate-950 border-slate-300'
                      : 'bg-zinc-950 text-white border-zinc-700'
                  }`}
                >
                  <LunarPhaseGlyph phase={activeMoonPhase.phase} size={13} animated={true} />
                  <span>Moon · {activeMoonPhase.phase}</span>
                </span>
                <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                  {MONTH_NAMES[selectedMonth]} {selectedYear} Schedule
                </span>
                <span className="text-[10px] font-mono text-slate-600 dark:text-slate-400">
                  (IST Timings)
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                {dailyMoonMonthTimeline.currentEntry && (
                  <button
                    type="button"
                    onClick={(e) => {
                      const curr = dailyMoonMonthTimeline.currentEntry!;
                      handlePlanetClick(e, 'Moon', curr.signIndex, curr.signName, 'transit');
                      setShowMoonScheduleModal(false);
                    }}
                    className="px-2 py-1 rounded-lg text-[10px] font-bold bg-purple-500/15 hover:bg-purple-500/25 text-purple-800 dark:text-purple-200 border border-purple-500/40 transition cursor-pointer"
                    title="Highlight Moon's Drishti aspects on the chart"
                  >
                    Drishti
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowMoonScheduleModal(false)}
                  className="p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white cursor-pointer"
                  title="Close Moon schedule"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Live Right Now Pada Summary + Selected Chart Date + Filter Tabs */}
            <div className="px-3.5 py-2.5 border-b border-slate-300/60 dark:border-white/10 space-y-2 bg-white/50 dark:bg-slate-900/40">
              {(() => {
                const isLiveWax = liveMoonNow.phaseInfo.phase === 'Waxing';
                const currEntry = dailyMoonMonthTimeline.currentEntry;
                return (
                  <div
                    className={`rounded-xl px-3 py-2 border shadow-sm space-y-1.5 ${
                      isLiveWax
                        ? 'bg-white text-slate-950 border-slate-300'
                        : 'bg-zinc-950 text-white border-zinc-700'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <LunarPhaseGlyph phase={liveMoonNow.phaseInfo.phase} size={16} animated={true} />
                        <div>
                          <div className="text-[11px] font-extrabold flex items-center gap-1.5 flex-wrap">
                            <span>Right Now · {liveMoonNow.istNow.fullLabel} IST</span>
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500 text-slate-950 text-[9.5px] font-extrabold">
                              Current Pada: P{liveMoonNow.currentPadaSpan.pada}
                            </span>
                          </div>
                          <div className={`text-[10px] font-semibold mt-0.5 ${isLiveWax ? 'text-slate-700' : 'text-zinc-300'}`}>
                            {liveMoonNow.phaseInfo.paksha} ({liveMoonNow.phaseInfo.illuminationPct}%) · Lord: {liveMoonNow.signLordship} ({liveMoonNow.signLordCode})
                          </div>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[11px] font-extrabold font-mono tabular-nums">
                          H{liveMoonNow.houseNum} {liveMoonNow.signName} ({liveMoonNow.signTamil})
                        </div>
                        <div className={`text-[10.5px] font-bold ${isLiveWax ? 'text-slate-800' : 'text-zinc-200'}`}>
                          ★ {liveMoonNow.nakshatraName} P{liveMoonNow.currentPadaSpan.pada} {liveMoonNow.starLordCode}
                        </div>
                      </div>
                    </div>

                    {/* All 4 Padas (P1 - P4) of the active Nakshatra Right Now */}
                    <div
                      className={`pt-1.5 border-t space-y-1 text-[10px] ${
                        isLiveWax ? 'border-slate-200 text-slate-800' : 'border-zinc-800 text-zinc-200'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1 text-[9.5px] font-bold">
                        <span>
                          ★ {liveMoonNow.nakSpan.nakshatraName} ({liveMoonNow.starLordCode}) · 4 Padas (IST)
                        </span>
                        <span className="font-mono tabular-nums opacity-85">
                          {liveMoonNow.nakSpan.fromIstFull} &rarr; {liveMoonNow.nakSpan.toIstFull} IST
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                        {liveMoonNow.fourPadas.map((pSpan) => (
                          <div
                            key={`live-pada-${pSpan.globalPadaIndex}`}
                            className={`rounded-md px-2 py-1 border flex items-center justify-between gap-1.5 text-[9.5px] ${
                              pSpan.isLiveNow
                                ? 'bg-emerald-500/20 border-emerald-500 font-extrabold ring-1 ring-emerald-500/50'
                                : isLiveWax
                                ? 'bg-slate-50 border-slate-200 text-slate-700'
                                : 'bg-zinc-900 border-zinc-800 text-zinc-300'
                            }`}
                          >
                            <span className="flex items-center gap-1 shrink-0">
                              <span className="font-extrabold">P{pSpan.pada}</span>
                              {pSpan.isLiveNow && (
                                <span className="text-[8.5px] px-1 rounded bg-emerald-500 text-slate-950 font-extrabold">
                                  NOW
                                </span>
                              )}
                            </span>
                            <span className="font-mono tabular-nums truncate">
                              {pSpan.rangeIstCompact}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {currEntry && !liveMoonNow.isSelectedTodayIst && (
                      <div
                        className={`pt-1 border-t flex flex-wrap items-center justify-between gap-1 text-[9.5px] ${
                          isLiveWax ? 'border-slate-200 text-slate-700' : 'border-zinc-800 text-zinc-300'
                        }`}
                      >
                        <span>
                          Selected on Chart: <strong>{currEntry.dateLabel} ({currEntry.weekday})</strong> · H{currEntry.houseNum} {currEntry.signName} · ★ {currEntry.nakshatraName} P{currEntry.pada} {currEntry.starLordCode}
                        </span>
                        {currEntry.isCustomOverride && (
                          <span className="px-1 py-0.2 rounded bg-emerald-500 text-slate-950 font-bold text-[8.5px]">
                            Custom
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* View Filter Tabs */}
              <div className="flex items-center gap-1.5 text-[10.5px]">
                <button
                  type="button"
                  onClick={() => setMoonScheduleFilter('all')}
                  className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer ${
                    moonScheduleFilter === 'all'
                      ? 'bg-amber-500 text-slate-950 shadow-sm'
                      : 'glass-control text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  All Days ({dailyMoonMonthTimeline.entries.length})
                </button>
                <button
                  type="button"
                  onClick={() => setMoonScheduleFilter('next')}
                  className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer ${
                    moonScheduleFilter === 'next'
                      ? 'bg-amber-500 text-slate-950 shadow-sm'
                      : 'glass-control text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  Next Coming ({dailyMoonMonthTimeline.nextDays.length})
                </button>
                <button
                  type="button"
                  onClick={() => setMoonScheduleFilter('past')}
                  className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer ${
                    moonScheduleFilter === 'past'
                      ? 'bg-amber-500 text-slate-950 shadow-sm'
                      : 'glass-control text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  Past Previous ({dailyMoonMonthTimeline.pastDays.length})
                </button>
              </div>
            </div>

            {/* Scrollable Schedule List */}
            <div className="flex-1 overflow-y-auto p-3 space-y-3 text-[11px]">
              {(moonScheduleFilter === 'all' || moonScheduleFilter === 'next') && (
                <div className="space-y-1.5">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-400 flex items-center justify-between">
                    <span>Next Coming Days in {MONTH_NAMES[selectedMonth]}</span>
                    <span className="font-mono">{dailyMoonMonthTimeline.nextDays.length} days</span>
                  </div>
                  {dailyMoonMonthTimeline.nextDays.length > 0 ? (
                    <div className="space-y-1.5">
                      {dailyMoonMonthTimeline.nextDays.map(entry => {
                        const isWax = entry.phase === 'Waxing';
                        return (
                          <button
                            key={`moon-next-${entry.day}`}
                            type="button"
                            onClick={() => setSelectedDay(entry.day)}
                            className="w-full text-left rounded-lg px-2.5 py-2 glass-control hover:border-amber-400/70 transition space-y-1.5 cursor-pointer"
                            title={`Jump chart to ${entry.dateLabel}, ${selectedYear}`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white w-[74px] shrink-0">
                                  {entry.dateLabel} · {entry.weekday}
                                </span>
                                <span
                                  className={`inline-flex items-center gap-1 text-[9.5px] font-extrabold px-1.5 py-0.5 rounded border shrink-0 ${
                                    isWax
                                      ? 'bg-white text-slate-950 border-slate-300'
                                      : 'bg-zinc-950 text-white border-zinc-700'
                                  }`}
                                >
                                  <LunarPhaseGlyph phase={entry.phase} size={10} animated={false} />
                                  <span>{entry.phase}</span>
                                </span>
                              </div>

                              <div className="flex items-center gap-2.5 flex-wrap text-[10.5px]">
                                <span className="font-mono font-bold text-amber-800 dark:text-amber-300">
                                  H{entry.houseNum} {entry.signName}
                                </span>
                                <span className="text-[10px] text-slate-600 dark:text-slate-400 font-medium">
                                  Lord: <strong>{entry.signLordship} ({entry.signLordCode})</strong>
                                </span>
                              </div>
                            </div>

                            <div className="space-y-1.5 pl-1.5 border-l-2 border-slate-300 dark:border-slate-700">
                              {entry.nakshatraGroups.map((grp, gIdx) => (
                                <div key={`next-${entry.day}-${grp.nakshatraName}-${gIdx}`} className="space-y-1">
                                  <div className="flex flex-wrap items-center justify-between gap-1 text-[10px]">
                                    <span className="font-bold text-slate-900 dark:text-slate-100">
                                      ★ {grp.nakshatraName} {grp.starLordCode}
                                    </span>
                                    {grp.spanRangeIst && (
                                      <span className="font-mono tabular-nums text-[9px] text-slate-500 dark:text-slate-400">
                                        {grp.spanRangeIst}
                                      </span>
                                    )}
                                  </div>
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                                    {grp.padas.map((pSpan) => (
                                      <div
                                        key={`next-pada-${entry.day}-${pSpan.globalPadaIndex}`}
                                        className={`rounded px-1.5 py-0.5 flex items-center justify-between gap-1 text-[9.5px] border ${
                                          pSpan.isLiveNow
                                            ? 'bg-emerald-500/20 border-emerald-500 text-emerald-950 dark:text-emerald-200 font-extrabold'
                                            : pSpan.isActiveAtChartRef
                                            ? 'bg-amber-500/15 border-amber-500/50 text-slate-950 dark:text-white font-bold'
                                            : 'bg-slate-900/5 dark:bg-white/5 border-transparent text-slate-700 dark:text-slate-300'
                                        }`}
                                      >
                                        <span className="font-bold shrink-0">
                                          P{pSpan.pada}
                                          {pSpan.isLiveNow && (
                                            <span className="ml-1 text-[8px] px-1 rounded bg-emerald-500 text-slate-950">
                                              NOW
                                            </span>
                                          )}
                                        </span>
                                        <span className="font-mono tabular-nums truncate">
                                          {pSpan.rangeIstCompact}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="rounded-lg px-3 py-2 bg-slate-900/5 dark:bg-white/5 text-slate-500 dark:text-slate-400 text-[10.5px]">
                      End of {MONTH_NAMES[selectedMonth]} reached — switch to Next Month for later days.
                    </div>
                  )}
                </div>
              )}

              {(moonScheduleFilter === 'all' || moonScheduleFilter === 'past') && (
                <div className="space-y-1.5">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-400 flex items-center justify-between">
                    <span>Past Previous Days in {MONTH_NAMES[selectedMonth]}</span>
                    <span className="font-mono">{dailyMoonMonthTimeline.pastDays.length} days</span>
                  </div>
                  {dailyMoonMonthTimeline.pastDays.length > 0 ? (
                    <div className="space-y-1.5">
                      {dailyMoonMonthTimeline.pastDays.map(entry => {
                        const isWax = entry.phase === 'Waxing';
                        return (
                          <button
                            key={`moon-past-${entry.day}`}
                            type="button"
                            onClick={() => setSelectedDay(entry.day)}
                            className="w-full text-left rounded-lg px-2.5 py-2 glass-control hover:border-amber-400/70 transition space-y-1.5 cursor-pointer opacity-90 hover:opacity-100"
                            title={`Jump chart to ${entry.dateLabel}, ${selectedYear}`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white w-[74px] shrink-0">
                                  {entry.dateLabel} · {entry.weekday}
                                </span>
                                <span
                                  className={`inline-flex items-center gap-1 text-[9.5px] font-extrabold px-1.5 py-0.5 rounded border shrink-0 ${
                                    isWax
                                      ? 'bg-white text-slate-950 border-slate-300'
                                      : 'bg-zinc-950 text-white border-zinc-700'
                                  }`}
                                >
                                  <LunarPhaseGlyph phase={entry.phase} size={10} animated={false} />
                                  <span>{entry.phase}</span>
                                </span>
                              </div>

                              <div className="flex items-center gap-2.5 flex-wrap text-[10.5px]">
                                <span className="font-mono font-bold text-amber-800 dark:text-amber-300">
                                  H{entry.houseNum} {entry.signName}
                                </span>
                                <span className="text-[10px] text-slate-600 dark:text-slate-400 font-medium">
                                  Lord: <strong>{entry.signLordship} ({entry.signLordCode})</strong>
                                </span>
                              </div>
                            </div>

                            <div className="space-y-1.5 pl-1.5 border-l-2 border-slate-300 dark:border-slate-700">
                              {entry.nakshatraGroups.map((grp, gIdx) => (
                                <div key={`past-${entry.day}-${grp.nakshatraName}-${gIdx}`} className="space-y-1">
                                  <div className="flex flex-wrap items-center justify-between gap-1 text-[10px]">
                                    <span className="font-bold text-slate-900 dark:text-slate-100">
                                      ★ {grp.nakshatraName} {grp.starLordCode}
                                    </span>
                                    {grp.spanRangeIst && (
                                      <span className="font-mono tabular-nums text-[9px] text-slate-500 dark:text-slate-400">
                                        {grp.spanRangeIst}
                                      </span>
                                    )}
                                  </div>
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                                    {grp.padas.map((pSpan) => (
                                      <div
                                        key={`past-pada-${entry.day}-${pSpan.globalPadaIndex}`}
                                        className={`rounded px-1.5 py-0.5 flex items-center justify-between gap-1 text-[9.5px] border ${
                                          pSpan.isLiveNow
                                            ? 'bg-emerald-500/20 border-emerald-500 text-emerald-950 dark:text-emerald-200 font-extrabold'
                                            : pSpan.isActiveAtChartRef
                                            ? 'bg-amber-500/15 border-amber-500/50 text-slate-950 dark:text-white font-bold'
                                            : 'bg-slate-900/5 dark:bg-white/5 border-transparent text-slate-700 dark:text-slate-300'
                                        }`}
                                      >
                                        <span className="font-bold shrink-0">
                                          P{pSpan.pada}
                                          {pSpan.isLiveNow && (
                                            <span className="ml-1 text-[8px] px-1 rounded bg-emerald-500 text-slate-950">
                                              NOW
                                            </span>
                                          )}
                                        </span>
                                        <span className="font-mono tabular-nums truncate">
                                          {pSpan.rangeIstCompact}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="rounded-lg px-3 py-2 bg-slate-900/5 dark:bg-white/5 text-slate-500 dark:text-slate-400 text-[10.5px]">
                      Day 1 of {MONTH_NAMES[selectedMonth]} selected — switch to Prev Month for earlier days.
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
          </div>
        )}
      </div>

      {/* SECTION 3: EVENT MANUFACTURING ENGINE */}
      {expandEventEngine && (
        <EventManufacturingEngine
          personId={personId}
          activeProfile={activeProfile}
          natalLagnaIdx={natalLagnaIdx}
          natalRashiIdx={natalRashiIdx}
          selectedMonth={selectedMonth}
          selectedYear={selectedYear}
          activeDashaHierarchy={activeDashaHierarchy}
          flattenedD1={natalD1Placements}
          flattenedD9={activeRecord.placements.filter((p: any) => p.chart_type === 'D9')}
          transitPlacements={transitPlacements}
          monthlyMoonSpans={monthlyMoonSpans}
          monthlyGrahaSpans={monthlyGrahaSpans}
          geminiApiKey={geminiKeyInput}
          anthropicApiKey={(typeof window !== 'undefined' ? localStorage.getItem('astro_anthropic_api_key') : '') || undefined}
          onSnapshotChange={setLiveEventEngineSuperset}
        />
      )}
        </>
      )}

      {/* Audio Voice Inspector Modal for individual cell click when in grid mode */}
      {viewMode === 'grid' && (
        <AudioVoiceInspector
          isOpen={isInspectorOpen}
          onClose={() => setIsInspectorOpen(false)}
          context={inspectorHouseContext}
          activeProvider={selectedLlmProvider}
          onChangeProvider={(newProv) => {
            setSelectedLlmProvider(newProv);
            try {
              localStorage.setItem('astro_llm_provider', newProv);
            } catch {}
            setInspectorHouseContext(prev => prev ? { ...prev, preferredLlmProvider: newProv } : prev);
          }}
        />
      )}

      <LocalBatchSchedulerModal
        isOpen={isBatchModalOpen}
        onClose={() => setIsBatchModalOpen(false)}
        selectedMonth={selectedMonth}
        selectedYear={selectedYear}
        onChangeMonthYear={(m, y) => {
          setSelectedMonth(m);
          setSelectedYear(y);
        }}
        buildContextForSelectedMonth={() => buildMonthlyHouseContext('local_qwen')}
        yearOptions={yearOptions}
      />

      <OriginalSourcePromptModal
        isOpen={isOriginalSourceModalOpen}
        onClose={() => setIsOriginalSourceModalOpen(false)}
        buildContextForSelectedMonth={() => buildMonthlyHouseContext()}
        selectedMonthName={MONTH_NAMES[selectedMonth]}
        selectedYear={selectedYear}
        initialDomain={originalSourceInitialDomain}
      />
    </div>
  );
};

