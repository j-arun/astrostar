import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Edit3,
  Info,
  ListTree,
  Pause,
  Play,
  Sparkles,
  X
} from 'lucide-react';
import type { NatalPersonProfileInput, NatalPlacementRow, NatalV1EnrichmentInput } from '../services/natalDashaPromiseEngine';
import {
  buildV2DivisionalCharts,
  SOUTH_INDIAN_GRID_CELLS,
  type V2DivisionalChartModel,
  type V2PlanetEntry
} from './vargaCatalog';

export interface V2ChartExperienceProps {
  profile: NatalPersonProfileInput;
  symbolicLabel: string;
  placements: NatalPlacementRow[];
  enrichment?: NatalV1EnrichmentInput;
  onEditSymbolicLabel: () => void;
}

const PLANET_TEXT_TONE: Record<string, string> = {
  Lagna: 'text-[#9ce0ff] font-bold',
  Sun: 'text-[#ffd56b]',
  Moon: 'text-sky-100',
  Mars: 'text-rose-200',
  Mercury: 'text-emerald-200',
  Jupiter: 'text-[#ffe082]',
  Venus: 'text-pink-100',
  Saturn: 'text-indigo-100',
  Rahu: 'text-slate-200',
  Ketu: 'text-orange-200'
};

function getPanchangaForProfile(personId: string) {
  if (personId === '001ME') {
    return [
      { label: 'Tithi (திதி)', value: 'கிருஷ்ணபட்ச தசமி (36.54 நாழிகை)' },
      { label: 'Yoga (யோகம்)', value: 'விருத்தி (23.17 நாழிகை)' },
      { label: 'Karana (கரணம்)', value: 'விஷ்டி (08.26 நாழிகை)' },
      { label: 'Hora (ஹோரை)', value: 'சுக்ரன் ஹோரை (Venus Hora)' }
    ];
  }
  return [
    { label: 'Tithi (திதி)', value: 'கிருஷ்ணபட்ச பஞ்சமி (28.12 நாழிகை)' },
    { label: 'Yoga (யோகம்)', value: 'சுகர்மம் (19.45 நாழிகை)' },
    { label: 'Karana (கரணம்)', value: 'தைதுலை (12.30 நாழிகை)' },
    { label: 'Hora (ஹோரை)', value: 'சந்திர ஹோரை (Moon Hora)' }
  ];
}

const MiniSouthIndianPreview: React.FC<{ chart: V2DivisionalChartModel; isActive: boolean }> = ({
  chart,
  isActive
}) => {
  return (
    <div
      className={`grid grid-cols-4 grid-rows-4 gap-[2px] w-full aspect-square rounded-lg p-[2.5px] ${
        isActive ? 'bg-amber-300/20' : 'bg-[#1a284f]/70'
      }`}
    >
      {Array.from({ length: 16 }).map((_, idx) => {
        const r = Math.floor(idx / 4);
        const c = idx % 4;
        if (r >= 1 && r <= 2 && c >= 1 && c <= 2) {
          if (r === 1 && c === 1) {
            return (
              <div
                key={`center-${chart.code}`}
                className="col-span-2 row-span-2 rounded-[4px] bg-[#1b2b55]/85 flex flex-col items-center justify-center border border-white/15"
              >
                <span className={`text-[11px] font-bold tracking-tight ${isActive ? 'text-[#ffd56b]' : 'text-white'}`}>
                  {chart.code}
                </span>
                <span className="text-[7px] text-sky-200/80 uppercase tracking-wider leading-none mt-0.5">
                  {chart.lagnaSignName.slice(0, 3)}
                </span>
              </div>
            );
          }
          return null;
        }
        const cell = SOUTH_INDIAN_GRID_CELLS.find(g => g.r === r && g.c === c);
        if (!cell) return null;
        const occ = chart.bySign[cell.signIndex] || [];
        const isLagna = cell.signIndex === chart.lagnaSignIndex;
        const hasMoon = occ.some(o => o.name === 'Moon');
        const nonLagna = occ.filter(o => !o.isLagna);

        return (
          <div
            key={`${chart.code}-${cell.signIndex}`}
            className={`relative rounded-[3px] flex flex-col items-center justify-center leading-none overflow-hidden border ${
              isLagna
                ? 'bg-[#8ad4ff]/25 border-[#8ad4ff]/70'
                : hasMoon
                ? 'bg-sky-200/15 border-sky-200/45'
                : 'bg-white/[0.08] border-white/[0.10]'
            }`}
          >
            {hasMoon && (
              <span
                className="absolute top-[1px] right-[1.5px] text-[6px] leading-none text-sky-100 drop-shadow-[0_0_2px_rgba(186,230,253,0.85)]"
                aria-label="Moon sign"
              >
                ☽
              </span>
            )}
            {nonLagna.length > 0 ? (
              <span className={`text-[6.5px] font-mono font-bold ${isLagna ? 'text-[#ffe082]' : 'text-white/90'}`}>
                {nonLagna.slice(0, 2).map(p => p.shortCode).join('')}
                {nonLagna.length > 2 ? '·' : ''}
              </span>
            ) : isLagna ? (
              <span className="text-[6.5px] font-mono font-bold text-[#9ce0ff]">As</span>
            ) : null}
          </div>
        );
      })}
    </div>
  );
};

export const V2ChartExperience: React.FC<V2ChartExperienceProps> = ({
  profile,
  symbolicLabel,
  placements,
  enrichment,
  onEditSymbolicLabel
}) => {
  const charts = useMemo(
    () => buildV2DivisionalCharts({ profile, placements, enrichment }),
    [profile, placements, enrichment]
  );

  const [selectedCode, setSelectedCode] = useState<string>('D1');
  const [isRolling, setIsRolling] = useState<boolean>(true);
  const [isHoverPaused, setIsHoverPaused] = useState<boolean>(false);

  // VS Code-style collapsible right-hand pane (hidden by default for clean chart focus)
  const [isSidePaneOpen, setIsSidePaneOpen] = useState<boolean>(false);
  const [showPlacementsSection, setShowPlacementsSection] = useState<boolean>(true);
  const [showHighlightsSection, setShowHighlightsSection] = useState<boolean>(true);
  const [showPanchangaInfo, setShowPanchangaInfo] = useState<boolean>(false);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (charts.length === 0) return;
    if (!charts.some(c => c.code === selectedCode)) {
      setSelectedCode(charts[0].code);
    }
  }, [charts, selectedCode]);

  const activeChart = useMemo(
    () => charts.find(c => c.code === selectedCode) || charts[0],
    [charts, selectedCode]
  );

  const panchangaRows = useMemo(
    () => getPanchangaForProfile(profile.person_id),
    [profile.person_id]
  );

  const togglePaneTarget = (target: 'placements' | 'highlights') => {
    if (target === 'placements') {
      if (!isSidePaneOpen) {
        setIsSidePaneOpen(true);
        setShowPlacementsSection(true);
      } else {
        setShowPlacementsSection(prev => {
          const next = !prev;
          if (!next && !showHighlightsSection) setIsSidePaneOpen(false);
          return next;
        });
      }
    } else {
      if (!isSidePaneOpen) {
        setIsSidePaneOpen(true);
        setShowHighlightsSection(true);
      } else {
        setShowHighlightsSection(prev => {
          const next = !prev;
          if (!next && !showPlacementsSection) setIsSidePaneOpen(false);
          return next;
        });
      }
    }
  };

  const handleManualScroll = (dir: -1 | 1) => {
    const el = scrollContainerRef.current;
    if (el) {
      el.scrollBy({ left: dir * 320, behavior: 'smooth' });
    }
  };

  const cycleChart = (dir: -1 | 1) => {
    if (charts.length === 0) return;
    const idx = charts.findIndex(c => c.code === selectedCode);
    const nextIdx = (idx + dir + charts.length) % charts.length;
    setSelectedCode(charts[nextIdx].code);
  };

  const shouldMarquee = charts.length > 5;
  const displayStrip = shouldMarquee ? [...charts, ...charts] : charts;
  const marqueeDurationSec = Math.max(28, charts.length * 3.6);

  const renderCompactHouseCell = (signIndex: number, shortSign: string, fullSign: string) => {
    if (!activeChart) return null;
    const occ: V2PlanetEntry[] = activeChart.bySign[signIndex] || [];
    const isLagna = signIndex === activeChart.lagnaSignIndex;
    const hasMoon = occ.some(o => o.name === 'Moon');
    const houseNum = ((signIndex - activeChart.lagnaSignIndex + 12) % 12) + 1;

    return (
      <div
        key={`m-${activeChart.code}-${signIndex}`}
        className={`rounded-xl p-2 flex flex-col min-h-[70px] sm:min-h-[76px] transition-colors ${
          isLagna
            ? 'v2-house-tile-lagna'
            : hasMoon
            ? 'v2-house-tile ring-1 ring-sky-200/45'
            : 'v2-house-tile'
        }`}
      >
        <div className="flex items-center justify-between gap-1 pb-1 border-b border-white/[0.10]">
          <span className={`text-[10px] font-semibold truncate ${isLagna ? 'text-[#ffe082]' : 'text-sky-100/90'}`}>
            {fullSign}
          </span>
          <span className="flex items-center gap-1 shrink-0">
            {hasMoon && (
              <span
                className="text-[11px] leading-none text-sky-100 drop-shadow-[0_0_4px_rgba(186,230,253,0.9)]"
                title="Moon (Janma / Chart Rashi)"
                aria-label="Moon placed here"
              >
                ☽
              </span>
            )}
            <span className="text-[9px] font-mono text-white/55 tabular-nums">
              H{houseNum}
            </span>
          </span>
        </div>

        <div className="flex-1 flex flex-wrap content-start gap-x-1.5 gap-y-0.5 pt-1.5">
          {occ.length === 0 ? (
            <span className="text-[9px] text-white/25 select-none" aria-hidden="true">
              {shortSign}
            </span>
          ) : (
            occ.map(item => (
              <span
                key={item.key}
                className={`text-[10px] font-semibold leading-tight whitespace-nowrap ${
                  PLANET_TEXT_TONE[item.name] || 'text-white'
                }`}
              >
                {item.shortCode}
                {item.isRetrograde ? (
                  <sup className="text-[7px] text-amber-300 ml-0.5">R</sup>
                ) : null}
              </span>
            ))
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="max-w-[1180px] mx-auto">
      {/* Main Twilight Glass Shell with VS Code-Style Right Hide/View Pane */}
      <div className="v2-twilight-canvas rounded-3xl overflow-hidden flex flex-col lg:flex-row min-h-[540px]">
        {/* LEFT / MAIN CANVAS: Compact Master Chart + Weather-Style Rolling Divisional Cards */}
        <div className="flex-1 min-w-0 p-4 sm:p-5 lg:p-6 flex flex-col justify-between gap-5">
          {/* Compact Top Heading Bar (mirrors the weather widget's clean airy header) */}
          {activeChart && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="v2-solar-orb w-10 h-10 rounded-full flex items-center justify-center shrink-0">
                  <span className="text-[11px] font-extrabold text-[#1e2d5c] tabular-nums">
                    {activeChart.code}
                  </span>
                </div>
                <div className="min-w-0">
                  <div className="flex items-baseline gap-2 flex-wrap">
                    <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight leading-none">
                      {activeChart.name}
                    </h1>
                    <span className="text-xs font-medium text-[#ffe082]">
                      {activeChart.focusLabel}
                    </span>
                  </div>
                  <p className="text-[11px] text-sky-100/75 mt-1 tabular-nums flex flex-wrap items-center gap-x-2">
                    <span>{symbolicLabel || profile.person_name}</span>
                    <span aria-hidden="true">·</span>
                    <span>Lagna {activeChart.lagnaSignName}{activeChart.lagnaDegree ? ` (${activeChart.lagnaDegree})` : ''}</span>
                    <span aria-hidden="true">·</span>
                    <span>{activeChart.entries.length} placements</span>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => cycleChart(-1)}
                  className="w-8 h-8 rounded-lg bg-white/[0.10] hover:bg-white/[0.18] border border-white/[0.15] flex items-center justify-center text-white cursor-pointer transition"
                  title="Previous chart"
                  aria-label="Previous chart"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => cycleChart(1)}
                  className="w-8 h-8 rounded-lg bg-white/[0.10] hover:bg-white/[0.18] border border-white/[0.15] flex items-center justify-center text-white cursor-pointer transition"
                  title="Next chart"
                  aria-label="Next chart"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* SECTION 1: COMPACT MASTER CHART (Distinct Deeper Royal Twilight Background) */}
          {activeChart && (
            <div className="flex justify-center">
              <div className="v2-main-chart-stage rounded-2xl p-2.5 sm:p-3 w-full max-w-[540px]">
                <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
                  {renderCompactHouseCell(12, 'Pis', 'Pisces')}
                  {renderCompactHouseCell(1, 'Ari', 'Aries')}
                  {renderCompactHouseCell(2, 'Tau', 'Taurus')}
                  {renderCompactHouseCell(3, 'Gem', 'Gemini')}

                  {renderCompactHouseCell(11, 'Aqu', 'Aquarius')}

                  {/* Compact Center Sanctuary */}
                  <div className="col-span-2 row-span-2 rounded-xl bg-[#182652]/75 border border-white/[0.14] flex flex-col items-center justify-center p-3 text-center">
                    <div className="text-3xl sm:text-4xl font-bold tracking-tight text-[#ffd56b] leading-none tabular-nums">
                      {activeChart.code}
                    </div>
                    <div className="text-xs font-semibold text-white mt-1.5">
                      {activeChart.name}
                    </div>
                    <div className="text-[10px] text-sky-100/70 mt-0.5">
                      {activeChart.focusLabel}
                    </div>
                    <div className="mt-2 pt-2 border-t border-white/[0.10] text-[10px] text-[#9ce0ff] tabular-nums">
                      {activeChart.lagnaSignName}{activeChart.lagnaDegree ? ` · ${activeChart.lagnaDegree}` : ''}
                    </div>
                  </div>

                  {renderCompactHouseCell(4, 'Can', 'Cancer')}

                  {renderCompactHouseCell(10, 'Cap', 'Capricorn')}
                  {renderCompactHouseCell(5, 'Leo', 'Leo')}

                  {renderCompactHouseCell(9, 'Sag', 'Sagittarius')}
                  {renderCompactHouseCell(8, 'Sco', 'Scorpio')}
                  {renderCompactHouseCell(7, 'Lib', 'Libra')}
                  {renderCompactHouseCell(6, 'Vir', 'Virgo')}
                </div>
              </div>
            </div>
          )}

          {/* SECTION 2: ROLLING DIVISIONAL CARDS (Weather-Widget Strip with Edge Arrows) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <div className="flex items-center gap-3">
                <div className="relative text-xs font-semibold text-white pb-1">
                  <span>Divisional Charts</span>
                  <span className="absolute left-1/2 -translate-x-1/2 bottom-0 w-7 h-[2.5px] rounded-full bg-[#8ad4ff]" />
                </div>
                <span className="text-[11px] text-sky-100/65 tabular-nums pb-1">
                  {charts.length} charts · click to load
                </span>
              </div>

              <button
                type="button"
                onClick={() => setIsRolling(r => !r)}
                className="px-2.5 py-1 rounded-lg bg-white/[0.10] hover:bg-white/[0.18] border border-white/[0.15] text-[11px] font-semibold text-white flex items-center gap-1 cursor-pointer transition whitespace-nowrap"
              >
                {isRolling ? <Pause className="w-3 h-3 text-[#ffd56b]" /> : <Play className="w-3 h-3 text-emerald-300" />}
                <span>{isRolling ? 'Pause' : 'Roll'}</span>
              </button>
            </div>

            {/* Strip with floating dark edge < > buttons matching reference image */}
            <div className="relative">
              <button
                type="button"
                onClick={() => handleManualScroll(-1)}
                className="absolute left-0 top-1/2 -translate-y-1/2 z-10 w-6 h-11 rounded-md bg-[#181d29]/80 hover:bg-[#181d29]/95 border border-white/15 flex items-center justify-center text-white cursor-pointer transition"
                title="Scroll left"
                aria-label="Scroll charts left"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => handleManualScroll(1)}
                className="absolute right-0 top-1/2 -translate-y-1/2 z-10 w-6 h-11 rounded-md bg-[#181d29]/80 hover:bg-[#181d29]/95 border border-white/15 flex items-center justify-center text-white cursor-pointer transition"
                title="Scroll right"
                aria-label="Scroll charts right"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>

              <div
                ref={scrollContainerRef}
                onMouseEnter={() => setIsHoverPaused(true)}
                onMouseLeave={() => setIsHoverPaused(false)}
                className="overflow-x-auto no-scrollbar py-1.5 px-7 v2-marquee-mask"
              >
                <div
                  className={`flex gap-2.5 w-max ${shouldMarquee && isRolling ? 'v2-marquee-track' : ''}`}
                  style={
                    shouldMarquee && isRolling
                      ? {
                          animationDuration: `${marqueeDurationSec}s`,
                          animationPlayState: isHoverPaused ? 'paused' : 'running'
                        }
                      : undefined
                  }
                >
                  {displayStrip.map((chart, idx) => {
                    const isSelected = chart.code === activeChart?.code;
                    return (
                      <button
                        key={`${chart.code}-${idx}`}
                        type="button"
                        onClick={() => setSelectedCode(chart.code)}
                        className={`w-[126px] shrink-0 rounded-xl p-2.5 text-center transition-all duration-200 cursor-pointer flex flex-col items-center gap-2 ${
                          isSelected
                            ? 'v2-rolling-tile-active -translate-y-0.5'
                            : 'v2-rolling-tile hover:-translate-y-0.5'
                        }`}
                      >
                        <div className="w-full flex items-baseline justify-between gap-1 leading-none">
                          <span className={`text-xs font-bold tabular-nums ${isSelected ? 'text-[#ffd56b]' : 'text-white'}`}>
                            {chart.code}
                          </span>
                          <span className="text-[9px] text-sky-100/70 truncate">
                            {chart.name}
                          </span>
                        </div>

                        <div className="w-[84px]">
                          <MiniSouthIndianPreview chart={chart} isActive={isSelected} />
                        </div>

                        <div className="leading-tight w-full">
                          <div className="text-[10px] font-medium text-white/95 truncate">
                            {chart.focusLabel}
                          </div>
                          <div className="text-[9px] text-sky-100/65 mt-0.5 truncate">
                            {chart.lagnaSignName}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ================================================================= */}
        {/* RIGHT-HAND VS CODE STYLE HIDE & VIEW PANE                         */}
        {/* ================================================================= */}
        <div className="flex flex-col-reverse lg:flex-row border-t lg:border-t-0 lg:border-l border-white/[0.14] bg-[#1e2f63]/55 backdrop-blur-md">
          {/* Expandable Inspector Drawer */}
          {isSidePaneOpen && (
            <aside className="w-full lg:w-[272px] flex flex-col divide-y divide-white/[0.12] text-[11px] max-h-[580px] overflow-y-auto">
              {/* Pane 1: Chart Placements (Collapsible) */}
              {activeChart && (
                <div>
                  <button
                    type="button"
                    onClick={() => setShowPlacementsSection(v => !v)}
                    className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left bg-white/[0.06] hover:bg-white/[0.10] transition cursor-pointer"
                  >
                    <span className="font-semibold text-white tracking-tight">
                      {activeChart.code} Placements
                    </span>
                    <span className="flex items-center gap-1.5 text-[10px] text-sky-100/65 tabular-nums">
                      <span>{activeChart.entries.length}</span>
                      {showPlacementsSection ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </span>
                  </button>

                  {showPlacementsSection && (
                    <div className="px-3 py-1.5 divide-y divide-white/[0.06] tabular-nums">
                      {activeChart.entries.map(item => (
                        <div key={item.key} className="py-1.5 flex items-baseline justify-between gap-2">
                          <div className="min-w-0">
                            <span className={`font-semibold ${item.isLagna ? 'text-[#9ce0ff]' : 'text-white'}`}>
                              {item.name}
                            </span>
                            {item.isRetrograde && (
                              <span className="text-[9px] text-[#ffd56b] ml-1 font-bold">R</span>
                            )}
                            {item.nakshatra && (
                              <div className="text-[9.5px] text-sky-100/60 truncate">
                                {item.nakshatra}{item.pada ? ` P${item.pada}` : ''}
                              </div>
                            )}
                          </div>
                          <div className="text-right shrink-0">
                            <div className="text-[10.5px] text-sky-100/90">
                              {item.signName.slice(0, 3)} · H{item.house}
                            </div>
                            {item.degree && (
                              <div className="text-[9.5px] font-mono text-sky-100/55">
                                {item.degree}
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Pane 2: Highlights (Fixed below placements in same pane, sleek small text) */}
              <div>
                <button
                  type="button"
                  onClick={() => setShowHighlightsSection(v => !v)}
                  className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left bg-white/[0.06] hover:bg-white/[0.10] transition cursor-pointer"
                >
                  <span className="font-semibold text-white tracking-tight">
                    Highlights
                  </span>
                  {showHighlightsSection ? <ChevronUp className="w-3.5 h-3.5 text-sky-100/65" /> : <ChevronDown className="w-3.5 h-3.5 text-sky-100/65" />}
                </button>

                {showHighlightsSection && (
                  <div className="px-3 py-2 space-y-2 text-[10.5px]">
                    <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-white/[0.07]">
                      <span className="text-sky-100/60">Symbolic Name</span>
                      <button
                        type="button"
                        onClick={onEditSymbolicLabel}
                        className="inline-flex items-center gap-1 font-medium text-white hover:text-[#ffd56b] cursor-pointer truncate max-w-[145px]"
                        title="Edit symbolic label"
                      >
                        <span className="truncate">{symbolicLabel || profile.person_name}</span>
                        <Edit3 className="w-2.5 h-2.5 text-[#ffd56b] shrink-0" />
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-white/[0.07]">
                      <span className="text-sky-100/60">Calculated Age</span>
                      <span className="font-medium text-white tabular-nums">
                        {profile.age != null ? `${profile.age} yrs` : 'Redacted'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-white/[0.07]">
                      <span className="text-sky-100/60">Birth Lagna</span>
                      <span className="font-medium text-[#9ce0ff] text-right truncate max-w-[145px]">
                        {profile.birth_lagna}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-white/[0.07]">
                      <span className="text-sky-100/60">Birth Rashi</span>
                      <span className="font-medium text-rose-200 text-right truncate max-w-[145px]">
                        {profile.birth_rashi}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-white/[0.07]">
                      <span className="text-sky-100/60">Star &amp; Pada</span>
                      <span className="font-medium text-emerald-200 text-right truncate max-w-[145px]">
                        {profile.birth_star} (P{profile.birth_star_pada})
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-white/[0.07]">
                      <span className="text-sky-100/60">Panchanga</span>
                      <button
                        type="button"
                        onClick={() => setShowPanchangaInfo(true)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/[0.10] hover:bg-white/[0.18] border border-white/[0.16] text-[10px] font-semibold text-[#9ce0ff] cursor-pointer transition"
                      >
                        <Info className="w-2.5 h-2.5" />
                        <span>Info</span>
                      </button>
                    </div>

                    {/* Very Bottom: Short & Sweet Dasha Balance Without Losing Any Content */}
                    <div className="pt-0.5 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sky-100/60">Dasha Balance</span>
                        <span className="font-mono font-semibold text-[#ffd56b] tabular-nums">
                          {profile.dasha_balance_years}y {profile.dasha_balance_months}m {profile.dasha_balance_days}d
                        </span>
                      </div>
                      <div className="text-[9.5px] text-sky-100/70">
                        {profile.starting_dasha_lord}
                      </div>
                      {profile.dasha_balance_text && (
                        <div className="text-[9.5px] font-mono text-white/80 leading-snug pt-0.5">
                          {profile.dasha_balance_text}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </aside>
          )}

          {/* Slim Always-Accessible VS Code Style Activity Rail */}
          <div className="flex lg:flex-col items-center justify-center lg:justify-start gap-1.5 p-1.5 bg-[#17254e]/75 lg:border-l border-white/[0.10] shrink-0">
            <button
              type="button"
              onClick={() => togglePaneTarget('placements')}
              className={`relative w-8 h-8 rounded-lg flex items-center justify-center transition cursor-pointer ${
                isSidePaneOpen && showPlacementsSection
                  ? 'bg-white/[0.16] text-white'
                  : 'text-sky-100/65 hover:text-white hover:bg-white/[0.08]'
              }`}
              title={`${activeChart?.code || 'Chart'} Placements (Show / Hide)`}
              aria-label="Toggle placements pane"
            >
              <ListTree className="w-4 h-4" />
              {isSidePaneOpen && showPlacementsSection && (
                <span className="hidden lg:block absolute right-0 top-1.5 bottom-1.5 w-[2px] rounded-full bg-[#8ad4ff]" />
              )}
            </button>

            <button
              type="button"
              onClick={() => togglePaneTarget('highlights')}
              className={`relative w-8 h-8 rounded-lg flex items-center justify-center transition cursor-pointer ${
                isSidePaneOpen && showHighlightsSection
                  ? 'bg-white/[0.16] text-white'
                  : 'text-sky-100/65 hover:text-white hover:bg-white/[0.08]'
              }`}
              title="Highlights (Show / Hide)"
              aria-label="Toggle highlights pane"
            >
              <Sparkles className="w-4 h-4" />
              {isSidePaneOpen && showHighlightsSection && (
                <span className="hidden lg:block absolute right-0 top-1.5 bottom-1.5 w-[2px] rounded-full bg-[#8ad4ff]" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowPanchangaInfo(true)}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-[#9ce0ff] hover:text-white hover:bg-white/[0.08] transition cursor-pointer"
              title="Panchanga Info"
              aria-label="Open Panchanga info"
            >
              <Info className="w-4 h-4" />
            </button>

            {isSidePaneOpen && (
              <button
                type="button"
                onClick={() => setIsSidePaneOpen(false)}
                className="lg:mt-auto w-8 h-8 rounded-lg flex items-center justify-center text-sky-100/55 hover:text-white hover:bg-white/[0.08] transition cursor-pointer"
                title="Hide right pane"
                aria-label="Hide right pane"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Click-Only Panchanga Info Popover */}
      {showPanchangaInfo && (
        <div
          className="fixed inset-0 z-[100] bg-[#121c3a]/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowPanchangaInfo(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Birth Panchanga details"
        >
          <div
            className="v2-twilight-canvas rounded-2xl w-full max-w-sm border border-white/20 overflow-hidden shadow-2xl"
            onClick={e => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-white/15 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-xs font-bold text-white">
                  Panchanga (பஞ்சாங்கம்)
                </h3>
                <p className="text-[10px] text-sky-100/70">
                  Birth Panchanga · {profile.person_id}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPanchangaInfo(false)}
                className="w-7 h-7 rounded-lg bg-white/[0.10] hover:bg-white/[0.18] flex items-center justify-center text-white cursor-pointer"
                aria-label="Close Panchanga info"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="p-4 divide-y divide-white/[0.10] text-xs">
              {panchangaRows.map(row => (
                <div key={row.label} className="py-2.5 first:pt-0 last:pb-0 flex items-baseline justify-between gap-3">
                  <span className="text-sky-100/70 shrink-0 text-[11px]">{row.label}</span>
                  <span className="font-semibold text-white text-right text-[11px]">{row.value}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
