import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Info,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Target,
  X
} from 'lucide-react';
import {
  calculateGrahaDrishti,
  getLordOwnedSigns,
  getSignIndexFromName,
  getTwoLetterLordCode,
  MONTH_NAMES,
  PLANET_ICONS,
  SOUTH_INDIAN_SIGNS
} from '../components/MonthlyTransitView';
import { ingestedPersonsRegistry } from '../data/apiService';
import storedPersonsData from '../data/stored_persons.json';
import { getVimshottariDashaForDate } from '../data/dashaCalculator';
import {
  calculateMonthlyMoonSpans,
  calculateSittingGrahasInHouseTimeline,
  getGrahaTransitPosition,
  getMoonPhaseForDate,
  getNakshatraLordByName,
  toCanonicalNakshatraName,
  type HouseNatalStarTarget
} from '../data/transitEphemeris';
import { cleanNatalPlanetName } from '../services/natalDashaPromiseEngine';
import {
  computeMonthlyOverlaysBundle,
  type MonthlyDashaSpan,
  type MonthlyOverlayCardItem,
  type OverlayRole
} from './monthlyOverlayEngine';

export interface V2MonthlyTransitViewProps {
  personId: string;
  symbolicLabel?: string;
}

const GRAHA_SYMBOL: Record<string, string> = {
  Sun: '☉',
  Moon: '☽',
  Mars: '♂',
  Mercury: '☿',
  Jupiter: '♃',
  Venus: '♀',
  Saturn: '♄',
  Rahu: '☊',
  Ketu: '☋'
};

const GRAHA_ACCENT_TEXT: Record<string, string> = {
  Saturn: 'text-indigo-200',
  Jupiter: 'text-[#ffe082]',
  Rahu: 'text-purple-200',
  Ketu: 'text-orange-200',
  Mars: 'text-rose-200',
  Sun: 'text-[#ffd56b]',
  Venus: 'text-pink-200',
  Mercury: 'text-emerald-200',
  Moon: 'text-sky-100'
};

const ROLE_META: Record<
  OverlayRole,
  {
    title: string;
    shortTitle: string;
    accentLine: string;
    badgeCls: string;
    cardGlowCls: string;
    pillTextCls: string;
  }
> = {
  MD: {
    title: 'MD Overlay',
    shortTitle: 'Mahadasha',
    accentLine: 'bg-[#ffd56b]',
    badgeCls: 'bg-[#ffd56b]/20 text-[#ffe082] border-[#ffd56b]/45',
    cardGlowCls: 'ring-1 ring-[#ffd56b]/40',
    pillTextCls: 'text-[#ffe082]'
  },
  AD: {
    title: 'AD Overlay',
    shortTitle: 'Antardasha',
    accentLine: 'bg-[#8ad4ff]',
    badgeCls: 'bg-[#8ad4ff]/20 text-[#bce7ff] border-[#8ad4ff]/45',
    cardGlowCls: 'ring-1 ring-[#8ad4ff]/40',
    pillTextCls: 'text-[#9ce0ff]'
  },
  PD: {
    title: 'PD Overlay',
    shortTitle: 'Pratyantardasha',
    accentLine: 'bg-emerald-300',
    badgeCls: 'bg-emerald-400/20 text-emerald-200 border-emerald-300/45',
    cardGlowCls: 'ring-1 ring-emerald-300/40',
    pillTextCls: 'text-emerald-200'
  }
};

function formatDaySpanShort(monthIdx: number, startDay: number, endDay: number, daysInMonth: number): string {
  const mon = MONTH_NAMES[monthIdx].slice(0, 3);
  if (startDay === 1 && endDay === daysInMonth) return `All ${mon} (1–${daysInMonth})`;
  if (startDay === endDay) return `${mon} ${startDay}`;
  return `${mon} ${startDay}–${endDay}`;
}

interface OverlayMovingStripProps {
  role: OverlayRole;
  monthIndex: number;
  daysInMonth: number;
  spans: MonthlyDashaSpan[];
  items: MonthlyOverlayCardItem[];
  onSelectOverlay: (item: MonthlyOverlayCardItem) => void;
}

const OverlayMovingStrip: React.FC<OverlayMovingStripProps> = ({
  role,
  monthIndex,
  daysInMonth,
  spans,
  items,
  onSelectOverlay
}) => {
  const meta = ROLE_META[role];
  const [isRolling, setIsRolling] = useState<boolean>(true);
  const [isHoverPaused, setIsHoverPaused] = useState<boolean>(false);
  const scrollerRef = useRef<HTMLDivElement | null>(null);

  const primaryLordSummary = spans
    .map(s => (s.natalSignName ? `${s.lord} (${s.natalSignName})` : s.lord))
    .join(' · ');

  const shouldMarquee = items.length >= 2 && isRolling;
  const repeatCount = items.length >= 4 ? 2 : items.length >= 2 ? 4 : 1;
  const displayCards = shouldMarquee
    ? Array.from({ length: repeatCount }).flatMap((_, copyIdx) =>
        items.map(item => ({ item, copyIdx }))
      )
    : items.map(item => ({ item, copyIdx: 0 }));

  const durationSec = Math.max(18, items.length * 6.5);

  const scrollByDir = (dir: -1 | 1) => {
    const el = scrollerRef.current;
    if (el) el.scrollBy({ left: dir * 240, behavior: 'smooth' });
  };

  return (
    <div className="v2-main-chart-stage rounded-2xl p-3 sm:p-3.5 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
        <div className="flex items-center gap-2.5 min-w-0 flex-wrap">
          <div className="relative text-xs font-bold text-white pb-1 shrink-0">
            <span>{meta.title}</span>
            <span className={`absolute left-0 right-0 bottom-0 h-[2.5px] rounded-full ${meta.accentLine}`} />
          </div>
          <span className="text-[11px] text-sky-100/75 truncate">
            {meta.shortTitle}: <strong className="text-white">{primaryLordSummary || '—'}</strong>
          </span>
          <span className={`text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded border ${meta.badgeCls}`}>
            {items.length} {items.length === 1 ? 'overlay' : 'overlays'}
          </span>
        </div>

        {items.length >= 2 && (
          <button
            type="button"
            onClick={() => setIsRolling(r => !r)}
            className="px-2 py-1 rounded-lg bg-white/[0.10] hover:bg-white/[0.18] border border-white/[0.14] text-[10.5px] font-semibold text-white flex items-center gap-1 cursor-pointer transition whitespace-nowrap"
          >
            {isRolling ? <Pause className="w-3 h-3 text-[#ffd56b]" /> : <Play className="w-3 h-3 text-emerald-300" />}
            <span>{isRolling ? 'Pause' : 'Roll'}</span>
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <div className="rounded-xl bg-white/[0.04] border border-white/[0.09] px-3 py-2.5 text-[11px] text-sky-100/65">
          No transiting graha overlays natal {meta.shortTitle} lord {spans[0]?.lord || ''} during {MONTH_NAMES[monthIndex]}.
        </div>
      ) : (
        <div className="relative">
          {items.length >= 2 && (
            <>
              <button
                type="button"
                onClick={() => scrollByDir(-1)}
                className="absolute left-0 top-1/2 -translate-y-1/2 z-10 w-5 h-10 rounded-md bg-[#181d29]/80 hover:bg-[#181d29]/95 border border-white/15 flex items-center justify-center text-white cursor-pointer transition"
                aria-label={`Scroll ${meta.title} left`}
              >
                <ChevronLeft className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => scrollByDir(1)}
                className="absolute right-0 top-1/2 -translate-y-1/2 z-10 w-5 h-10 rounded-md bg-[#181d29]/80 hover:bg-[#181d29]/95 border border-white/15 flex items-center justify-center text-white cursor-pointer transition"
                aria-label={`Scroll ${meta.title} right`}
              >
                <ChevronRight className="w-3 h-3" />
              </button>
            </>
          )}

          <div
            ref={scrollerRef}
            onMouseEnter={() => setIsHoverPaused(true)}
            onMouseLeave={() => setIsHoverPaused(false)}
            className={`overflow-x-auto no-scrollbar py-1 ${items.length >= 2 ? 'px-6 v2-marquee-mask' : 'px-0.5'}`}
          >
            <div
              className={`flex gap-2.5 w-max ${shouldMarquee ? 'v2-marquee-track' : ''}`}
              style={
                shouldMarquee
                  ? {
                      animationDuration: `${durationSec}s`,
                      animationPlayState: isHoverPaused ? 'paused' : 'running'
                    }
                  : undefined
              }
            >
              {displayCards.map(({ item, copyIdx }) => (
                <button
                  key={`${item.id}-${copyIdx}`}
                  type="button"
                  aria-hidden={copyIdx > 0}
                  tabIndex={copyIdx > 0 ? -1 : 0}
                  onClick={() => onSelectOverlay(item)}
                  className={`w-[186px] shrink-0 rounded-xl p-2.5 text-left v2-rolling-tile ${meta.cardGlowCls} hover:-translate-y-0.5 transition-all cursor-pointer flex flex-col gap-1.5`}
                  title={`Click to jump to ${MONTH_NAMES[monthIndex]} ${item.startDay} and highlight ${item.graha}'s Drishti`}
                >
                  <div className="flex items-center justify-between gap-2 leading-none">
                    <span className={`text-xs font-bold flex items-center gap-1.5 ${GRAHA_ACCENT_TEXT[item.graha] || 'text-white'}`}>
                      <span className="text-sm leading-none">{GRAHA_SYMBOL[item.graha] || '•'}</span>
                      <span>{item.graha}</span>
                      {item.hasRetrograde && (
                        <sup className="text-[8px] font-bold text-[#ffd56b]">R</sup>
                      )}
                    </span>
                    <span className={`text-[9.5px] font-mono font-bold tabular-nums px-1.5 py-0.5 rounded border ${meta.badgeCls}`}>
                      {item.days}d
                    </span>
                  </div>

                  <div className="text-[10.5px] text-white/95 leading-snug">
                    Over <span className={`font-semibold ${meta.pillTextCls}`}>{item.role} · {item.lord}</span>
                  </div>

                  <div className="flex items-center justify-between gap-1 pt-1 border-t border-white/[0.10] text-[9.5px] text-sky-100/75 tabular-nums">
                    <span className="truncate font-mono">
                      {formatDaySpanShort(monthIndex, item.startDay, item.endDay, daysInMonth)}
                    </span>
                    <span className="shrink-0 font-mono text-white/85">
                      H{item.houseFromLagna} · M{item.houseFromMoon}
                    </span>
                  </div>

                  <div className="text-[9.5px] text-sky-100/65 truncate">
                    {item.natalSignName} · {item.houseFromLagnaName}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const V2MonthlyTransitView: React.FC<V2MonthlyTransitViewProps> = ({
  personId,
  symbolicLabel
}) => {
  const realNow = useMemo(() => new Date(), []);
  const [selectedYear, setSelectedYear] = useState<number>(realNow.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<number>(realNow.getMonth());
  const [selectedDay, setSelectedDay] = useState<number>(realNow.getDate());

  const [activeRaycast, setActiveRaycast] = useState<{
    name: string;
    sourceSignIndex: number;
    sourceSignName: string;
    layer: 'natal' | 'transit';
    aspectTargets: { targetSignIndex: number; aspectType: string; aspectDegree: number }[];
  } | null>(null);

  const [selectedHouseSign, setSelectedHouseSign] = useState<number | null>(null);
  const [showMoonScheduleModal, setShowMoonScheduleModal] = useState<boolean>(false);

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setSelectedHouseSign(null);
        setShowMoonScheduleModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const activeRecord = useMemo(() => {
    return (
      ingestedPersonsRegistry[personId] ||
      (storedPersonsData as Record<string, any>)[personId] ||
      ingestedPersonsRegistry['001ME'] ||
      (storedPersonsData as Record<string, any>)['001ME']
    );
  }, [personId]);

  const activeProfile = activeRecord.profile;
  const natalLagnaIdx = useMemo(() => getSignIndexFromName(activeProfile.birth_lagna, 9), [activeProfile.birth_lagna]);
  const natalRashiIdx = useMemo(() => getSignIndexFromName(activeProfile.birth_rashi, 8), [activeProfile.birth_rashi]);

  const natalD1Placements = useMemo(
    () => (activeRecord.placements || []).filter((p: any) => !p.chart_type || p.chart_type === 'D1'),
    [activeRecord.placements]
  );

  const daysInMonth = useMemo(() => new Date(selectedYear, selectedMonth + 1, 0).getDate(), [selectedYear, selectedMonth]);

  useEffect(() => {
    if (selectedDay > daysInMonth) setSelectedDay(daysInMonth);
  }, [daysInMonth, selectedDay]);

  const activeDate = useMemo(
    () => new Date(Date.UTC(selectedYear, selectedMonth, selectedDay, 12, 0, 0)),
    [selectedYear, selectedMonth, selectedDay]
  );
  const activeDateIso = useMemo(() => activeDate.toISOString().slice(0, 10), [activeDate]);

  const activeMoonPhase = useMemo(() => getMoonPhaseForDate(activeDate), [activeDate]);

  const transitPlacements = useMemo(() => {
    const grahaKeys = ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn', 'Rahu', 'Ketu'];
    return grahaKeys.map(k => getGrahaTransitPosition(k, activeDate, natalLagnaIdx, natalRashiIdx));
  }, [activeDate, natalLagnaIdx, natalRashiIdx]);

  const activeDashaHierarchy = useMemo(
    () => getVimshottariDashaForDate(activeDateIso, activeRecord.dashaRecords, activeProfile),
    [activeDateIso, activeRecord.dashaRecords, activeProfile]
  );

  const pdLordOwnedSigns = useMemo(
    () => getLordOwnedSigns(activeDashaHierarchy.pratyantardasha),
    [activeDashaHierarchy.pratyantardasha]
  );

  const pdLordTransitAspectTargets = useMemo(() => {
    const pdShort = activeDashaHierarchy.pratyantardasha.split(' ')[0].toLowerCase();
    const pdTransit = transitPlacements.find(tp => tp.graha_key.toLowerCase().includes(pdShort));
    if (!pdTransit) return [];
    return calculateGrahaDrishti(pdTransit.transit_rashi_index, pdTransit.graha_key).map(a => a.targetSignIndex);
  }, [activeDashaHierarchy.pratyantardasha, transitPlacements]);

  // Deterministic monthly overlays & active Dasha transitions (ZERO LLM calls)
  const overlayBundle = useMemo(
    () =>
      computeMonthlyOverlaysBundle({
        year: selectedYear,
        month: selectedMonth,
        profile: activeProfile,
        placements: natalD1Placements,
        dashaRecords: activeRecord.dashaRecords
      }),
    [selectedYear, selectedMonth, activeProfile, natalD1Placements, activeRecord.dashaRecords]
  );

  // Full-month graha sign & motion spans (for monthly visit strips & key ingresses)
  const monthlyGrahaSpans = useMemo(() => {
    const grahaKeys = ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn', 'Rahu', 'Ketu'];
    const results: Array<{
      graha_key: string;
      sign_index: number;
      sign_name: string;
      start_day: number;
      end_day: number;
      is_retrograde: boolean;
      motion_type: 'Normal' | 'Vakra' | 'Adisara';
      is_exalted: boolean;
    }> = [];

    for (const gKey of grahaKeys) {
      let currSign = -1;
      let currRetro = false;
      let currMotion: 'Normal' | 'Vakra' | 'Adisara' = 'Normal';
      let spanStart = 1;
      const trackAdisara = gKey === 'Jupiter' || gKey === 'Saturn';

      for (let d = 1; d <= daysInMonth; d++) {
        const dt = new Date(Date.UTC(selectedYear, selectedMonth, d, 12, 0, 0));
        const pos = getGrahaTransitPosition(gKey, dt, natalLagnaIdx, natalRashiIdx);
        const posMotion: 'Normal' | 'Vakra' | 'Adisara' = pos.motion_type || (pos.is_retrograde ? 'Vakra' : 'Normal');
        const motionChanged = trackAdisara ? posMotion !== currMotion : !!pos.is_retrograde !== currRetro;

        if (currSign === -1) {
          currSign = pos.transit_rashi_index;
          currRetro = !!pos.is_retrograde;
          currMotion = posMotion;
          spanStart = d;
        } else if (pos.transit_rashi_index !== currSign || !!pos.is_retrograde !== currRetro || motionChanged) {
          const signDef = SOUTH_INDIAN_SIGNS.find(s => s.index === currSign) || SOUTH_INDIAN_SIGNS[0];
          results.push({
            graha_key: gKey,
            sign_index: currSign,
            sign_name: signDef.eng,
            start_day: spanStart,
            end_day: d - 1,
            is_retrograde: currRetro,
            motion_type: currMotion,
            is_exalted:
              (gKey === 'Venus' && currSign === 12) ||
              (gKey === 'Sun' && currSign === 1) ||
              (gKey === 'Jupiter' && currSign === 4) ||
              (gKey === 'Saturn' && currSign === 7) ||
              (gKey === 'Mars' && currSign === 10)
          });
          currSign = pos.transit_rashi_index;
          currRetro = !!pos.is_retrograde;
          currMotion = posMotion;
          spanStart = d;
        }
      }

      if (currSign !== -1) {
        const signDef = SOUTH_INDIAN_SIGNS.find(s => s.index === currSign) || SOUTH_INDIAN_SIGNS[0];
        results.push({
          graha_key: gKey,
          sign_index: currSign,
          sign_name: signDef.eng,
          start_day: spanStart,
          end_day: daysInMonth,
          is_retrograde: currRetro,
          motion_type: currMotion,
          is_exalted:
            (gKey === 'Venus' && currSign === 12) ||
            (gKey === 'Sun' && currSign === 1) ||
            (gKey === 'Jupiter' && currSign === 4) ||
            (gKey === 'Saturn' && currSign === 7) ||
            (gKey === 'Mars' && currSign === 10)
        });
      }
    }
    return results;
  }, [selectedYear, selectedMonth, daysInMonth, natalLagnaIdx, natalRashiIdx]);

  const monthlyKeyIngresses = useMemo(
    () =>
      monthlyGrahaSpans.filter(
        sp =>
          sp.graha_key !== 'Moon' &&
          (sp.start_day > 1 ||
            sp.is_exalted ||
            sp.motion_type === 'Adisara' ||
            (sp.is_retrograde && sp.graha_key !== 'Rahu' && sp.graha_key !== 'Ketu'))
      ),
    [monthlyGrahaSpans]
  );

  const monthlyMoonSpans = useMemo(
    () => calculateMonthlyMoonSpans(selectedYear, selectedMonth, natalLagnaIdx),
    [selectedYear, selectedMonth, natalLagnaIdx]
  );

  const selectedHouseTimeline = useMemo(() => {
    if (selectedHouseSign === null) return null;
    const signDef = SOUTH_INDIAN_SIGNS.find(s => s.index === selectedHouseSign);
    if (!signDef) return null;
    const natalTargets: HouseNatalStarTarget[] = natalD1Placements
      .filter((p: any) => {
        const norm = String(p.rashi_name || '').toLowerCase();
        return signDef.eng.toLowerCase().includes(norm) || norm.includes(signDef.tamil);
      })
      .map((p: any) => {
        const rawStar = String(p.nakshatra_name || p.star_name || '');
        return {
          bodyName: p.body_name,
          rawStar,
          canonicalStar: toCanonicalNakshatraName(rawStar),
          pada: Number(p.pada) || 1,
          degreeSputa: p.degree_sputa ? String(p.degree_sputa) : undefined
        };
      });
    return calculateSittingGrahasInHouseTimeline(
      selectedHouseSign,
      activeDate,
      natalLagnaIdx,
      natalRashiIdx,
      natalTargets
    );
  }, [selectedHouseSign, natalD1Placements, activeDate, natalLagnaIdx, natalRashiIdx]);

  const isCurrentMonth = selectedYear === realNow.getFullYear() && selectedMonth === realNow.getMonth();
  const isPastMonth =
    selectedYear < realNow.getFullYear() ||
    (selectedYear === realNow.getFullYear() && selectedMonth < realNow.getMonth());

  const prevMonthMeta = useMemo(() => {
    const m = selectedMonth === 0 ? 11 : selectedMonth - 1;
    const y = selectedMonth === 0 ? selectedYear - 1 : selectedYear;
    return { month: m, year: y, label: `${MONTH_NAMES[m].slice(0, 3)} ${y}` };
  }, [selectedMonth, selectedYear]);

  const nextMonthMeta = useMemo(() => {
    const m = selectedMonth === 11 ? 0 : selectedMonth + 1;
    const y = selectedMonth === 11 ? selectedYear + 1 : selectedYear;
    return { month: m, year: y, label: `${MONTH_NAMES[m].slice(0, 3)} ${y}` };
  }, [selectedMonth, selectedYear]);

  const yearOptions = useMemo(() => {
    const base = realNow.getFullYear();
    const list: number[] = [];
    for (let y = base - 15; y <= base + 15; y++) list.push(y);
    return list;
  }, [realNow]);

  const handlePrevMonth = () => {
    setSelectedYear(prevMonthMeta.year);
    setSelectedMonth(prevMonthMeta.month);
    setActiveRaycast(null);
    setSelectedHouseSign(null);
  };

  const handleNextMonth = () => {
    setSelectedYear(nextMonthMeta.year);
    setSelectedMonth(nextMonthMeta.month);
    setActiveRaycast(null);
    setSelectedHouseSign(null);
  };

  const handleResetToday = () => {
    setSelectedYear(realNow.getFullYear());
    setSelectedMonth(realNow.getMonth());
    setSelectedDay(realNow.getDate());
    setActiveRaycast(null);
    setSelectedHouseSign(null);
  };

  const handlePlanetClick = (
    e: React.MouseEvent,
    name: string,
    sourceSignIndex: number,
    sourceSignName: string,
    layer: 'natal' | 'transit'
  ) => {
    e.stopPropagation();
    if (
      activeRaycast &&
      activeRaycast.layer === layer &&
      activeRaycast.name === name &&
      activeRaycast.sourceSignIndex === sourceSignIndex
    ) {
      setActiveRaycast(null);
      return;
    }
    const aspectTargets = calculateGrahaDrishti(sourceSignIndex, name);
    setActiveRaycast({ name, sourceSignIndex, sourceSignName, layer, aspectTargets });
  };

  const handleSelectOverlayCard = (item: MonthlyOverlayCardItem) => {
    setSelectedDay(item.startDay);
    const signDef = SOUTH_INDIAN_SIGNS.find(s => s.index === item.natalSignIndex);
    const aspectTargets = calculateGrahaDrishti(item.natalSignIndex, item.graha);
    setActiveRaycast({
      name: item.graha,
      sourceSignIndex: item.natalSignIndex,
      sourceSignName: signDef?.eng || item.natalSignName,
      layer: 'transit',
      aspectTargets
    });
  };

  const getAspectInfo = (signIndex: number) => {
    if (!activeRaycast) return null;
    return activeRaycast.aspectTargets.find(t => t.targetSignIndex === signIndex) || null;
  };

  const mdLordClean = cleanNatalPlanetName(activeDashaHierarchy.mahadasha) || activeDashaHierarchy.mahadasha;
  const adLordClean = cleanNatalPlanetName(activeDashaHierarchy.antardasha) || activeDashaHierarchy.antardasha;
  const pdLordClean = cleanNatalPlanetName(activeDashaHierarchy.pratyantardasha) || activeDashaHierarchy.pratyantardasha;

  const currentMdSign = overlayBundle.planetSignIndices[mdLordClean];
  const currentAdSign = overlayBundle.planetSignIndices[adLordClean];
  const currentPdSign = overlayBundle.planetSignIndices[pdLordClean];

  return (
    <div className="max-w-[1220px] mx-auto space-y-4">
      <div className="v2-twilight-canvas rounded-3xl overflow-hidden p-4 sm:p-5 lg:p-6 space-y-4">
        {/* ================================================================= */}
        {/* TOP MONTH TIMELINE HEADER & CONTROLLER (NO LLM / READ-ONLY)       */}
        {/* ================================================================= */}
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="v2-solar-orb w-10 h-10 rounded-full flex items-center justify-center shrink-0">
                <span className="text-[11px] font-extrabold text-[#1e2d5c] tabular-nums">
                  {MONTH_NAMES[selectedMonth].slice(0, 3).toUpperCase()}
                </span>
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight leading-none">
                    {MONTH_NAMES[selectedMonth]} {selectedYear}
                  </h1>
                  <span
                    className={`text-[10.5px] font-semibold px-2 py-0.5 rounded border ${
                      isCurrentMonth
                        ? 'bg-emerald-400/20 text-emerald-200 border-emerald-300/45'
                        : isPastMonth
                        ? 'bg-white/[0.10] text-sky-100/80 border-white/[0.18]'
                        : 'bg-[#8ad4ff]/20 text-[#bce7ff] border-[#8ad4ff]/45'
                    }`}
                  >
                    {isCurrentMonth ? 'Current Month' : isPastMonth ? 'Past Month' : 'Upcoming Month'}
                  </span>
                </div>
                <p className="text-[11px] text-sky-100/75 mt-1 tabular-nums flex flex-wrap items-center gap-x-2">
                  <span>{symbolicLabel || activeProfile.person_name}</span>
                  <span aria-hidden="true">·</span>
                  <span>Day {selectedDay} of {daysInMonth}</span>
                  <span aria-hidden="true">·</span>
                  <span>Read-only D1 transit &amp; overlays</span>
                </p>
              </div>
            </div>

            {/* Clean Prev / Select / Next / Today Month Controller */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handlePrevMonth}
                className="h-8 px-2.5 rounded-lg bg-white/[0.10] hover:bg-white/[0.18] border border-white/[0.15] text-[11px] font-semibold text-white flex items-center gap-1 cursor-pointer transition"
                title={`Previous month (${prevMonthMeta.label})`}
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Prev</span>
              </button>

              <select
                value={selectedMonth}
                onChange={e => {
                  setSelectedMonth(Number(e.target.value));
                  setActiveRaycast(null);
                  setSelectedHouseSign(null);
                }}
                aria-label="Select month"
                className="h-8 rounded-lg px-2.5 bg-[#1b2b55]/85 border border-white/[0.18] text-[11px] font-semibold text-[#ffe082] focus:outline-none focus:ring-1 focus:ring-[#8ad4ff] cursor-pointer"
              >
                {MONTH_NAMES.map((m, idx) => (
                  <option key={m} value={idx} className="bg-[#1b2b55] text-white">
                    {m}
                  </option>
                ))}
              </select>

              <select
                value={selectedYear}
                onChange={e => {
                  setSelectedYear(Number(e.target.value));
                  setActiveRaycast(null);
                  setSelectedHouseSign(null);
                }}
                aria-label="Select year"
                className="h-8 rounded-lg px-2.5 bg-[#1b2b55]/85 border border-white/[0.18] text-[11px] font-semibold text-[#ffe082] tabular-nums focus:outline-none focus:ring-1 focus:ring-[#8ad4ff] cursor-pointer"
              >
                {yearOptions.map(y => (
                  <option key={y} value={y} className="bg-[#1b2b55] text-white">
                    {y}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={handleNextMonth}
                className="h-8 px-2.5 rounded-lg bg-white/[0.10] hover:bg-white/[0.18] border border-white/[0.15] text-[11px] font-semibold text-white flex items-center gap-1 cursor-pointer transition"
                title={`Next month (${nextMonthMeta.label})`}
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>

              {!isCurrentMonth && (
                <button
                  type="button"
                  onClick={handleResetToday}
                  className="h-8 px-2.5 rounded-lg bg-[#ffd56b]/20 hover:bg-[#ffd56b]/30 border border-[#ffd56b]/50 text-[11px] font-semibold text-[#ffe082] flex items-center gap-1 cursor-pointer transition"
                  title="Jump back to current month"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Current</span>
                </button>
              )}
            </div>
          </div>

          {/* Sleek 3-Stop Timeline Strip + Compact Intra-Month Day Scrubber */}
          <div className="rounded-xl bg-[#182652]/55 border border-white/[0.12] px-3 py-2 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-[11px] tabular-nums">
              <button
                type="button"
                onClick={handlePrevMonth}
                className="text-sky-100/70 hover:text-white transition cursor-pointer"
              >
                ← {prevMonthMeta.label}
              </button>
              <span className="text-white/25" aria-hidden="true">|</span>
              <span className="relative font-semibold text-white pb-0.5">
                {MONTH_NAMES[selectedMonth].slice(0, 3)} {selectedYear}
                <span className="absolute left-0 right-0 bottom-0 h-[2px] rounded-full bg-[#8ad4ff]" />
              </span>
              <span className="text-white/25" aria-hidden="true">|</span>
              <button
                type="button"
                onClick={handleNextMonth}
                className="text-sky-100/70 hover:text-white transition cursor-pointer"
              >
                {nextMonthMeta.label} →
              </button>
            </div>

            <div className="flex items-center gap-2 text-[11px] tabular-nums">
              <span className="text-sky-100/65">Day</span>
              <button
                type="button"
                onClick={() => setSelectedDay(d => Math.max(1, d - 1))}
                className="w-6 h-6 rounded bg-white/[0.08] hover:bg-white/[0.16] border border-white/[0.12] text-white flex items-center justify-center cursor-pointer"
                aria-label="Previous day"
              >
                ‹
              </button>
              <input
                type="range"
                min={1}
                max={daysInMonth}
                value={selectedDay}
                onChange={e => setSelectedDay(Number(e.target.value))}
                className="w-24 sm:w-32 accent-[#8ad4ff] cursor-pointer"
                aria-label="Select day of month"
              />
              <span className="font-mono font-bold text-[#ffe082] w-6 text-center">{selectedDay}</span>
              <button
                type="button"
                onClick={() => setSelectedDay(d => Math.min(daysInMonth, d + 1))}
                className="w-6 h-6 rounded bg-white/[0.08] hover:bg-white/[0.16] border border-white/[0.12] text-white flex items-center justify-center cursor-pointer"
                aria-label="Next day"
              >
                ›
              </button>
              <div className="hidden md:flex items-center gap-1 pl-2 border-l border-white/[0.12]">
                {[1, 10, 15, 20, 25].filter(d => d <= daysInMonth).map(d => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setSelectedDay(d)}
                    className={`px-1.5 py-0.5 rounded font-mono text-[10px] cursor-pointer transition ${
                      selectedDay === d
                        ? 'bg-[#8ad4ff] text-[#152246] font-bold'
                        : 'text-sky-100/70 hover:text-white hover:bg-white/[0.10]'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Active Graha Drishti Raycast Status Line */}
        {activeRaycast && (
          <div className="rounded-xl bg-purple-500/20 border border-purple-300/40 px-3.5 py-2 text-[11px] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <Sparkles className="w-3.5 h-3.5 text-purple-200 shrink-0" />
              <span className="text-white font-semibold">
                {activeRaycast.layer === 'natal' ? 'Natal' : 'Transit'} {activeRaycast.name}
              </span>
              <span className="text-purple-100/85">
                in {activeRaycast.sourceSignName.split(' ')[0]} → Drishti on{' '}
                {activeRaycast.aspectTargets
                  .map(t => `H${((t.targetSignIndex - natalLagnaIdx + 12) % 12) + 1}`)
                  .join(', ')}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setActiveRaycast(null)}
              className="px-2 py-0.5 rounded bg-white/[0.10] hover:bg-white/[0.20] text-white text-[10px] font-semibold flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3 h-3" />
              Clear
            </button>
          </div>
        )}

        {/* ================================================================= */}
        {/* MAIN AREA: D1 DUAL-LAYER CHART (LEFT) + DASHA SUMMARY (RIGHT)     */}
        {/* ================================================================= */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* MAJOR AREA: D1 TRANSIT CHART */}
          <div className="lg:col-span-8 min-w-0">
            <div className="v2-main-chart-stage rounded-2xl p-2 sm:p-3">
              <div className="grid grid-cols-4 grid-rows-4 gap-1.5 sm:gap-2">
                {[0, 1, 2, 3].map(rowIdx =>
                  [0, 1, 2, 3].map(colIdx => {
                    // Center 2x2: Live Graha Spotlight
                    if ((rowIdx === 1 || rowIdx === 2) && (colIdx === 1 || colIdx === 2)) {
                      if (rowIdx === 1 && colIdx === 1) {
                        const moonLive = transitPlacements.find(t => t.graha_key === 'Moon');
                        const innerKeys = ['Mercury', 'Mars', 'Venus'] as const;
                        return (
                          <div
                            key="v2-center"
                            className="col-span-2 row-span-2 rounded-xl bg-[#182652]/80 border border-white/[0.15] p-2 sm:p-3 flex flex-col justify-between gap-2"
                          >
                            <div className="flex items-center justify-between gap-1 pb-1.5 border-b border-white/[0.10]">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-sky-100/80">
                                Live Graha Spotlight
                              </span>
                              <span className="text-[10px] font-mono tabular-nums font-bold text-[#ffe082]">
                                {MONTH_NAMES[selectedMonth].slice(0, 3)} {selectedDay}, {selectedYear}
                              </span>
                            </div>

                            {moonLive && (
                              <button
                                type="button"
                                onClick={() => setShowMoonScheduleModal(true)}
                                className={`w-full text-left rounded-lg px-2.5 py-1.5 border transition cursor-pointer ${
                                  activeMoonPhase.phase === 'Waxing'
                                    ? 'bg-white/95 text-slate-950 border-white'
                                    : 'bg-[#0f172a] text-white border-sky-200/35'
                                }`}
                                title="Click to view Moon's monthly schedule"
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <span className="text-[10.5px] font-bold flex items-center gap-1.5">
                                    <span>{activeMoonPhase.phase === 'Waxing' ? '☽' : '☾'}</span>
                                    <span>Moon · {activeMoonPhase.phase}</span>
                                  </span>
                                  <span className="text-[9.5px] font-mono font-bold tabular-nums opacity-85">
                                    H{moonLive.relative_to_natal_lagna.house_number} {moonLive.transit_rashi_name.split(' ')[0]}
                                  </span>
                                </div>
                                <div className="flex items-center justify-between gap-1 text-[9.5px] opacity-80 mt-0.5 tabular-nums">
                                  <span className="truncate">
                                    ★ {moonLive.graha_pada_chara.nakshatra_name} P{moonLive.graha_pada_chara.pada}{' '}
                                    {getTwoLetterLordCode(
                                      moonLive.graha_pada_chara.nakshatra_lord ||
                                        getNakshatraLordByName(moonLive.graha_pada_chara.nakshatra_name)
                                    )}
                                  </span>
                                  <span className="shrink-0 font-mono">
                                    {activeMoonPhase.illuminationPct}%
                                  </span>
                                </div>
                              </button>
                            )}

                            <div className="space-y-1 flex-1 flex flex-col justify-center">
                              {innerKeys.map(gKey => {
                                const tp = transitPlacements.find(t => t.graha_key === gKey);
                                if (!tp) return null;
                                const starLord = getTwoLetterLordCode(
                                  tp.graha_pada_chara.nakshatra_lord ||
                                    getNakshatraLordByName(tp.graha_pada_chara.nakshatra_name)
                                );
                                return (
                                  <button
                                    key={gKey}
                                    type="button"
                                    onClick={e =>
                                      handlePlanetClick(e, gKey, tp.transit_rashi_index, tp.transit_rashi_name, 'transit')
                                    }
                                    className="w-full text-left rounded-md px-2 py-1 bg-white/[0.07] hover:bg-white/[0.14] border border-white/[0.10] flex items-center justify-between gap-1.5 transition cursor-pointer"
                                    title={`Click to raycast ${gKey}'s Drishti`}
                                  >
                                    <span className={`text-[10px] font-bold flex items-center gap-1 shrink-0 ${GRAHA_ACCENT_TEXT[gKey]}`}>
                                      <span>{PLANET_ICONS[gKey]?.symbol}</span>
                                      <span>{gKey}</span>
                                    </span>
                                    <span className="text-[9.5px] text-sky-100/85 truncate tabular-nums">
                                      H{tp.relative_to_natal_lagna.house_number} {tp.transit_rashi_name.split(' ')[0]} · ★ {tp.graha_pada_chara.nakshatra_name} P{tp.graha_pada_chara.pada} {starLord}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      }
                      return null;
                    }

                    // Perimeter House Cell
                    const signDef = SOUTH_INDIAN_SIGNS.find(s => s.r === rowIdx && s.c === colIdx);
                    if (!signDef) return null;

                    const houseNum = ((signDef.index - natalLagnaIdx + 12) % 12) + 1;
                    const houseFromMoon = ((signDef.index - natalRashiIdx + 12) % 12) + 1;
                    const isLagnaHouse = houseNum === 1;
                    const isNatalMoonHouse = signDef.index === natalRashiIdx;

                    const natalOccupants = natalD1Placements.filter((p: any) => {
                      const norm = String(p.rashi_name || '').toLowerCase();
                      return signDef.eng.toLowerCase().includes(norm) || norm.includes(signDef.tamil);
                    });

                    const currentTransitsInSign = transitPlacements.filter(
                      tp => tp.transit_rashi_index === signDef.index
                    );
                    const moonTransitInSign = currentTransitsInSign.find(t => t.graha_key === 'Moon');
                    const exclusiveKeys = new Set(['Moon', 'Mercury', 'Mars', 'Venus']);
                    const monthlyVisitsForSign = monthlyGrahaSpans.filter(
                      sp =>
                        sp.sign_index === signDef.index &&
                        !exclusiveKeys.has(sp.graha_key) &&
                        !currentTransitsInSign.some(t => t.graha_key === sp.graha_key)
                    );

                    const aspectInfo = getAspectInfo(signDef.index);
                    const isAspectSource = activeRaycast?.sourceSignIndex === signDef.index;
                    const isAspectedTarget = !!aspectInfo && !isAspectSource;

                    const pdShort = pdLordClean.toLowerCase();
                    const isPdLordFocus =
                      pdLordOwnedSigns.includes(signDef.index) ||
                      natalOccupants.some((p: any) => String(p.body_name || '').toLowerCase().includes(pdShort)) ||
                      currentTransitsInSign.some(t => t.graha_key.toLowerCase().includes(pdShort)) ||
                      pdLordTransitAspectTargets.includes(signDef.index);

                    return (
                      <div
                        key={`cell-${signDef.index}`}
                        onClick={() =>
                          setSelectedHouseSign(prev => (prev === signDef.index ? null : signDef.index))
                        }
                        className={`rounded-xl p-1.5 sm:p-2 flex flex-col justify-between min-h-[126px] sm:min-h-[144px] cursor-pointer transition-all ${
                          isAspectSource
                            ? 'v2-house-tile ring-2 ring-[#ffd56b]'
                            : isAspectedTarget
                            ? 'v2-house-tile ring-2 ring-purple-300/75 bg-purple-500/15'
                            : isLagnaHouse
                            ? 'v2-house-tile-lagna'
                            : moonTransitInSign
                            ? 'v2-house-tile ring-1 ring-white/75'
                            : isNatalMoonHouse
                            ? 'v2-house-tile ring-1 ring-sky-200/50'
                            : isPdLordFocus
                            ? 'v2-house-tile ring-1 ring-[#ffd56b]/45'
                            : 'v2-house-tile'
                        }`}
                      >
                        {/* Cell Header */}
                        <div className="flex items-start justify-between gap-1 pb-1 border-b border-white/[0.10]">
                          <div className="flex items-center gap-1 min-w-0">
                            <span className="text-[11px] leading-none select-none" title={signDef.eng}>
                              {signDef.icon}
                            </span>
                            <div className="min-w-0 leading-tight">
                              <div className={`text-[9.5px] sm:text-[10.5px] font-bold truncate ${isLagnaHouse ? 'text-[#ffe082]' : 'text-white'}`}>
                                {signDef.tamil}
                              </div>
                              <div className="text-[7.5px] text-sky-100/60 hidden sm:block truncate">
                                {signDef.eng.split(' ')[0]}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {isNatalMoonHouse && (
                              <span
                                className="text-[11px] leading-none text-sky-100 drop-shadow-[0_0_4px_rgba(186,230,253,0.9)]"
                                title="Natal Moon (Janma Rashi)"
                                aria-label="Natal Moon sign"
                              >
                                ☽
                              </span>
                            )}
                            {moonTransitInSign && (
                              <button
                                type="button"
                                onClick={e => {
                                  e.stopPropagation();
                                  setShowMoonScheduleModal(true);
                                }}
                                className={`text-[7.5px] font-bold px-1 py-0.5 rounded leading-none cursor-pointer ${
                                  activeMoonPhase.phase === 'Waxing'
                                    ? 'bg-white text-slate-950'
                                    : 'bg-[#0f172a] text-white border border-sky-200/40'
                                }`}
                                title={`Transiting Moon (${activeMoonPhase.phase}) — click for monthly schedule`}
                              >
                                {activeMoonPhase.phase === 'Waxing' ? 'Wax' : 'Wan'}
                              </button>
                            )}
                            {isLagnaHouse && (
                              <span className="text-[7.5px] font-bold px-1 py-0.5 rounded bg-[#8ad4ff]/25 text-[#bce7ff] leading-none">
                                Lag
                              </span>
                            )}
                            <span
                              className={`text-[8.5px] font-mono font-bold tabular-nums px-1 py-0.5 rounded leading-none ${
                                isLagnaHouse
                                  ? 'bg-[#8ad4ff] text-[#152246]'
                                  : isAspectedTarget
                                  ? 'bg-purple-400 text-slate-950'
                                  : 'bg-white/[0.10] text-sky-100/90'
                              }`}
                            >
                              H{houseNum}
                            </span>
                          </div>
                        </div>

                        {/* Aspected Label */}
                        {isAspectedTarget && aspectInfo && (
                          <div className="mt-0.5 px-1 py-0.5 rounded bg-purple-400/20 text-[8px] font-semibold text-purple-100 flex items-center gap-1 truncate">
                            <Target className="w-2.5 h-2.5 shrink-0" />
                            <span className="truncate">{aspectInfo.aspectType}</span>
                          </div>
                        )}

                        {/* Natal + Active Transit Badges */}
                        <div className="my-1 space-y-0.5 flex-1 overflow-y-auto max-h-[82px] pr-0.5">
                          {natalOccupants.map((np: any) => {
                            const isSel =
                              activeRaycast?.layer === 'natal' &&
                              activeRaycast?.name === np.body_name &&
                              activeRaycast?.sourceSignIndex === signDef.index;
                            return (
                              <button
                                key={`n-${np.body_name}`}
                                type="button"
                                onClick={e => handlePlanetClick(e, np.body_name, signDef.index, signDef.eng, 'natal')}
                                className={`w-full text-left text-[8.5px] sm:text-[9px] px-1 py-0.5 rounded flex items-center justify-between gap-1 cursor-pointer transition ${
                                  isSel
                                    ? 'bg-white text-[#17254e] font-bold'
                                    : 'bg-white/[0.08] hover:bg-white/[0.15] text-sky-50/90'
                                }`}
                              >
                                <span className="truncate flex items-center gap-1">
                                  <span className="opacity-55 text-[8px]">●</span>
                                  <span className="truncate">{np.body_name}</span>
                                </span>
                                <span className="font-mono text-[8px] tabular-nums opacity-75 shrink-0">
                                  {np.is_retrograde ? '(R) ' : ''}
                                  {np.degree_sputa ? String(np.degree_sputa).split(' ')[0] : ''}
                                </span>
                              </button>
                            );
                          })}

                          {currentTransitsInSign.map(tp => {
                            const isSel =
                              activeRaycast?.layer === 'transit' &&
                              activeRaycast?.name === tp.graha_key &&
                              activeRaycast?.sourceSignIndex === signDef.index;
                            const isMoonTr = tp.graha_key === 'Moon';
                            return (
                              <button
                                key={`t-${tp.graha_key}`}
                                type="button"
                                onClick={e => handlePlanetClick(e, tp.graha_key, signDef.index, signDef.eng, 'transit')}
                                className={`w-full text-left text-[8.5px] sm:text-[9px] font-semibold px-1 py-0.5 rounded flex items-center justify-between gap-1 cursor-pointer transition ${
                                  isSel
                                    ? 'bg-[#ffd56b] text-[#17254e] font-bold'
                                    : isMoonTr
                                    ? activeMoonPhase.phase === 'Waxing'
                                      ? 'bg-white/90 text-slate-950'
                                      : 'bg-[#0f172a] text-white border border-sky-200/35'
                                    : 'bg-[#ffd56b]/18 hover:bg-[#ffd56b]/28 text-[#ffe082] border border-[#ffd56b]/35'
                                }`}
                              >
                                <span className="truncate flex items-center gap-1">
                                  <span className="text-[7.5px] font-mono opacity-80">Tr</span>
                                  <span className="truncate">{tp.graha_key}</span>
                                </span>
                                <span className="font-mono text-[8px] tabular-nums shrink-0 opacity-90">
                                  {tp.is_retrograde ? '(R) ' : ''}
                                  {tp.degree_sputa ? tp.degree_sputa.split(' ')[0] : ''}
                                </span>
                              </button>
                            );
                          })}

                          {monthlyVisitsForSign.map(sp => (
                            <button
                              key={`v-${sp.graha_key}-${sp.start_day}`}
                              type="button"
                              onClick={e => {
                                e.stopPropagation();
                                setSelectedDay(sp.start_day);
                              }}
                              className="w-full text-left text-[8px] px-1 py-0.5 rounded bg-white/[0.06] hover:bg-white/[0.14] border border-white/[0.12] text-sky-100/85 truncate cursor-pointer tabular-nums"
                              title={`Jump to ${MONTH_NAMES[selectedMonth]} ${sp.start_day}`}
                            >
                              • {sp.graha_key} ({MONTH_NAMES[selectedMonth].slice(0, 3)} {sp.start_day}–{sp.end_day})
                            </button>
                          ))}
                        </div>

                        {/* Cell Footer */}
                        <div className="pt-0.5 border-t border-white/[0.08] flex items-center justify-between text-[7.5px] text-sky-100/55 tabular-nums">
                          <span className="truncate">{signDef.lord.split(' ')[0]} · M{houseFromMoon}</span>
                          <span>{signDef.symbol}</span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* RIGHT-HAND SIDE: ACTIVE DASHA PERIOD SUMMARY & KEY SHIFTS */}
          <aside className="lg:col-span-4 space-y-3">
            {/* Active Dasha Period Card */}
            <div className="v2-main-chart-stage rounded-2xl p-3.5 space-y-3">
              <div className="flex items-start justify-between gap-2 pb-2 border-b border-white/[0.10]">
                <div>
                  <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-sky-100/75">
                    <Clock className="w-3.5 h-3.5 text-[#ffd56b]" />
                    <span>Active Dasha Period</span>
                  </div>
                  <p className="text-xs text-white/95 mt-1 leading-snug">
                    {MONTH_NAMES[selectedMonth]} {selectedDay}, {selectedYear} falls under{' '}
                    <strong className="text-[#ffe082]">{mdLordClean}</strong> /{' '}
                    <strong className="text-[#9ce0ff]">{adLordClean}</strong> /{' '}
                    <strong className="text-emerald-200">{pdLordClean}</strong>.
                  </p>
                </div>
              </div>

              <div className="space-y-2 text-[11px]">
                {[
                  {
                    role: 'MD' as OverlayRole,
                    label: 'Mahadasha (MD)',
                    lord: mdLordClean,
                    signIdx: currentMdSign,
                    dateSpan:
                      activeDashaHierarchy.mdStartDate && activeDashaHierarchy.mdEndDate
                        ? `${activeDashaHierarchy.mdStartDate} → ${activeDashaHierarchy.mdEndDate}`
                        : null
                  },
                  {
                    role: 'AD' as OverlayRole,
                    label: 'Antardasha (AD)',
                    lord: adLordClean,
                    signIdx: currentAdSign,
                    dateSpan:
                      activeDashaHierarchy.adStartDate && activeDashaHierarchy.adEndDate
                        ? `${activeDashaHierarchy.adStartDate} → ${activeDashaHierarchy.adEndDate}`
                        : null
                  },
                  {
                    role: 'PD' as OverlayRole,
                    label: 'Pratyantardasha (PD)',
                    lord: pdLordClean,
                    signIdx: currentPdSign,
                    dateSpan: `${activeDashaHierarchy.startDate} → ${activeDashaHierarchy.endDate} (${activeDashaHierarchy.totalDays}d)`
                  }
                ].map(row => {
                  const meta = ROLE_META[row.role];
                  const signDef = row.signIdx
                    ? SOUTH_INDIAN_SIGNS.find(s => s.index === row.signIdx)
                    : undefined;
                  const hL = row.signIdx ? ((row.signIdx - natalLagnaIdx + 12) % 12) + 1 : null;
                  const hM = row.signIdx ? ((row.signIdx - natalRashiIdx + 12) % 12) + 1 : null;
                  return (
                    <div
                      key={row.role}
                      className="rounded-xl bg-white/[0.06] border border-white/[0.11] px-3 py-2 flex items-start justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-[9.5px] uppercase tracking-wider text-sky-100/60 font-semibold">
                          {row.label}
                        </div>
                        <div className={`text-sm font-bold leading-tight mt-0.5 ${meta.pillTextCls}`}>
                          {row.lord}
                        </div>
                        {row.dateSpan && (
                          <div className="text-[9.5px] font-mono text-sky-100/65 tabular-nums mt-0.5">
                            {row.dateSpan}
                          </div>
                        )}
                      </div>
                      {signDef && hL && hM && (
                        <div className="text-right shrink-0 text-[10px] tabular-nums">
                          <div className="font-semibold text-white">
                            {signDef.eng.split(' ')[0]}
                          </div>
                          <div className="font-mono text-sky-100/70">
                            H{hL} · M{hM}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Mid-month PD transitions (if more than 1 PD falls in the selected month) */}
              {overlayBundle.pdSpans.length > 1 && (
                <div className="pt-2 border-t border-white/[0.10] space-y-1.5">
                  <div className="text-[9.5px] uppercase tracking-wider text-sky-100/60 font-semibold">
                    PD Changes in {MONTH_NAMES[selectedMonth]}
                  </div>
                  <div className="space-y-1">
                    {overlayBundle.pdSpans.map(sp => {
                      const activeHere = selectedDay >= sp.startDay && selectedDay <= sp.endDay;
                      return (
                        <button
                          key={`${sp.lord}-${sp.startDay}`}
                          type="button"
                          onClick={() => setSelectedDay(sp.startDay)}
                          className={`w-full text-left px-2 py-1 rounded-lg text-[10.5px] flex items-center justify-between gap-2 tabular-nums cursor-pointer transition ${
                            activeHere
                              ? 'bg-emerald-400/20 border border-emerald-300/45 text-emerald-100 font-semibold'
                              : 'bg-white/[0.05] hover:bg-white/[0.12] border border-white/[0.08] text-sky-100/80'
                          }`}
                        >
                          <span>{sp.lord} PD</span>
                          <span className="font-mono text-[9.5px]">
                            {MONTH_NAMES[selectedMonth].slice(0, 3)} {sp.startDay}–{sp.endDay}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Key Ingresses & Motion Shifts */}
            <div className="v2-main-chart-stage rounded-2xl p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-white/[0.10]">
                <span className="text-[10px] font-bold uppercase tracking-wider text-sky-100/75">
                  Monthly Shifts &amp; Retrogrades
                </span>
                <span className="text-[9.5px] font-mono text-sky-100/60 tabular-nums">
                  {monthlyKeyIngresses.length}
                </span>
              </div>

              {monthlyKeyIngresses.length === 0 ? (
                <p className="text-[11px] text-sky-100/65">
                  Steady month — no major sign ingresses or retrograde stations.
                </p>
              ) : (
                <div className="space-y-1 max-h-[168px] overflow-y-auto pr-0.5">
                  {monthlyKeyIngresses.map(sp => (
                    <button
                      key={`${sp.graha_key}-${sp.sign_index}-${sp.start_day}`}
                      type="button"
                      onClick={() => setSelectedDay(sp.start_day)}
                      className="w-full text-left px-2 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.12] border border-white/[0.08] flex items-center justify-between gap-2 text-[10.5px] tabular-nums cursor-pointer transition"
                    >
                      <span className="truncate text-white">
                        <span className={`font-semibold ${GRAHA_ACCENT_TEXT[sp.graha_key] || 'text-white'}`}>
                          {sp.graha_key}
                        </span>{' '}
                        <span className="text-sky-100/75">
                          → {sp.sign_name.split(' ')[0]}
                          {sp.is_retrograde ? ' (R)' : ''}
                          {sp.is_exalted ? ' ★' : ''}
                        </span>
                      </span>
                      <span className="font-mono text-[9.5px] text-sky-100/70 shrink-0">
                        {MONTH_NAMES[selectedMonth].slice(0, 3)} {sp.start_day}–{sp.end_day}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Minimal Legend */}
            <div className="rounded-xl bg-[#182652]/50 border border-white/[0.10] px-3 py-2 text-[10px] text-sky-100/75 flex flex-wrap items-center gap-x-3 gap-y-1">
              <span><strong className="text-white">Lag</strong> Birth Lagna</span>
              <span><strong className="text-sky-100">☽</strong> Natal Moon</span>
              <span><strong className="text-[#ffe082]">Tr</strong> Transit ({MONTH_NAMES[selectedMonth].slice(0, 3)} {selectedDay})</span>
              <span className="inline-flex items-center gap-1"><Info className="w-3 h-3" /> Click house or planet</span>
            </div>
          </aside>
        </div>

        {/* ================================================================= */}
        {/* 3 SEPARATE MOVING OVERLAY CARD SECTIONS: MD, AD, PD               */}
        {/* ================================================================= */}
        <div className="space-y-3 pt-1">
          <OverlayMovingStrip
            role="MD"
            monthIndex={selectedMonth}
            daysInMonth={daysInMonth}
            spans={overlayBundle.mdSpans}
            items={overlayBundle.mdOverlays}
            onSelectOverlay={handleSelectOverlayCard}
          />
          <OverlayMovingStrip
            role="AD"
            monthIndex={selectedMonth}
            daysInMonth={daysInMonth}
            spans={overlayBundle.adSpans}
            items={overlayBundle.adOverlays}
            onSelectOverlay={handleSelectOverlayCard}
          />
          <OverlayMovingStrip
            role="PD"
            monthIndex={selectedMonth}
            daysInMonth={daysInMonth}
            spans={overlayBundle.pdSpans}
            items={overlayBundle.pdOverlays}
            onSelectOverlay={handleSelectOverlayCard}
          />
        </div>
      </div>

      {/* READ-ONLY HOUSE TIMELINE MODAL */}
      {selectedHouseSign !== null && (() => {
        const signDef = SOUTH_INDIAN_SIGNS.find(s => s.index === selectedHouseSign);
        if (!signDef) return null;
        const hL = ((signDef.index - natalLagnaIdx + 12) % 12) + 1;
        const hM = ((signDef.index - natalRashiIdx + 12) % 12) + 1;
        return (
          <div
            className="fixed inset-0 z-[100] bg-[#121c3a]/70 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setSelectedHouseSign(null)}
            role="dialog"
            aria-modal="true"
            aria-label={`House ${hL} transit timeline`}
          >
            <div
              className="v2-twilight-canvas rounded-2xl w-full max-w-md border border-white/20 overflow-hidden shadow-2xl"
              onClick={e => e.stopPropagation()}
            >
              <div className="px-4 py-3 border-b border-white/15 flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-white">
                    {signDef.icon} House H{hL} · {signDef.eng.split(' ')[0]} ({signDef.tamil})
                  </h3>
                  <p className="text-[10.5px] text-sky-100/75 tabular-nums">
                    M{hM} from Natal Moon · Lord {signDef.lord.split(' ')[0]} · {MONTH_NAMES[selectedMonth].slice(0, 3)} {selectedDay}, {selectedYear}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedHouseSign(null)}
                  className="w-7 h-7 rounded-lg bg-white/[0.10] hover:bg-white/[0.18] flex items-center justify-center text-white cursor-pointer"
                  aria-label="Close house timeline"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="p-4 space-y-2.5 max-h-[400px] overflow-y-auto text-xs">
                {selectedHouseTimeline && selectedHouseTimeline.length > 0 ? (
                  selectedHouseTimeline.map(item => (
                    <div
                      key={item.grahaKey}
                      className="rounded-xl bg-white/[0.07] border border-white/[0.12] p-2.5 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={`font-bold ${GRAHA_ACCENT_TEXT[item.grahaKey] || 'text-white'}`}>
                          {item.grahaKey}
                          {item.isRetrograde ? ' (R)' : ''}
                        </span>
                        <span className="font-mono text-[10px] text-sky-100/80 tabular-nums">
                          {item.degreeSputa}
                        </span>
                      </div>
                      <div className="text-[10.5px] text-sky-100/80 tabular-nums">
                        ★ {item.currentStar} P{item.currentPada} ({item.currentStarLord})
                        {item.currentMatchedNatalBodies.length > 0 && (
                          <span className="ml-1.5 text-[#ffe082] font-semibold">
                            · over natal {item.currentMatchedNatalBodies.join(', ')}
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] font-mono text-sky-100/60 tabular-nums">
                        Stay: {item.stayStartDateStr} → {item.stayEndDateStr} ({item.stayDurationDays}d)
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="text-sky-100/70 text-[11px]">
                    No transiting graha sits in H{hL} on {MONTH_NAMES[selectedMonth]} {selectedDay}, {selectedYear}.
                  </p>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* READ-ONLY MOON MONTHLY SCHEDULE MODAL */}
      {showMoonScheduleModal && (
        <div
          className="fixed inset-0 z-[100] bg-[#121c3a]/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowMoonScheduleModal(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Moon monthly schedule"
        >
          <div
            className="v2-twilight-canvas rounded-2xl w-full max-w-md border border-white/20 overflow-hidden shadow-2xl"
            onClick={e => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-white/15 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-white">
                  ☽ Moon Schedule · {MONTH_NAMES[selectedMonth]} {selectedYear}
                </h3>
                <p className="text-[10.5px] text-sky-100/75">
                  Click any span to move the chart to that day
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowMoonScheduleModal(false)}
                className="w-7 h-7 rounded-lg bg-white/[0.10] hover:bg-white/[0.18] flex items-center justify-center text-white cursor-pointer"
                aria-label="Close Moon schedule"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="p-3 space-y-1.5 max-h-[420px] overflow-y-auto text-[11px]">
              {monthlyMoonSpans.map(sp => {
                const isSelectedSpan = selectedDay >= sp.startDay && selectedDay <= sp.endDay;
                return (
                  <button
                    key={`${sp.signIndex}-${sp.startDay}`}
                    type="button"
                    onClick={() => {
                      setSelectedDay(sp.startDay);
                      setShowMoonScheduleModal(false);
                    }}
                    className={`w-full text-left rounded-xl p-2.5 border flex items-center justify-between gap-2 cursor-pointer transition tabular-nums ${
                      isSelectedSpan
                        ? 'bg-[#8ad4ff]/25 border-[#8ad4ff]/65 text-white'
                        : 'bg-white/[0.06] hover:bg-white/[0.12] border-white/[0.10] text-sky-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-semibold">
                        {MONTH_NAMES[selectedMonth].slice(0, 3)} {sp.startDay}
                        {sp.endDay !== sp.startDay ? `–${sp.endDay}` : ''} · {sp.signName.split(' ')[0]} (H{sp.houseNumber})
                      </div>
                      <div className="text-[10px] text-sky-100/70 truncate">
                        {sp.nakshatras.join(' → ')}
                      </div>
                    </div>
                    <span
                      className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                        sp.moonPhase === 'Waxing'
                          ? 'bg-white text-slate-950'
                          : 'bg-[#0f172a] text-white border border-sky-200/35'
                      }`}
                    >
                      {sp.moonPhase}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
