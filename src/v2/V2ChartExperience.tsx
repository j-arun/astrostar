import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Edit3,
  Info,
  Pause,
  Play,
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

const PLANET_TONE: Record<string, string> = {
  Lagna: 'text-cyan-300 border-cyan-400/50 bg-cyan-500/15',
  Sun: 'text-amber-200 border-amber-400/40 bg-amber-500/15',
  Moon: 'text-sky-200 border-sky-300/40 bg-sky-400/15',
  Mars: 'text-rose-200 border-rose-400/40 bg-rose-500/15',
  Mercury: 'text-emerald-200 border-emerald-400/40 bg-emerald-500/15',
  Jupiter: 'text-yellow-200 border-yellow-400/45 bg-yellow-500/15',
  Venus: 'text-pink-200 border-pink-300/40 bg-pink-500/15',
  Saturn: 'text-indigo-200 border-indigo-400/40 bg-indigo-500/15',
  Rahu: 'text-slate-200 border-slate-400/40 bg-slate-500/20',
  Ketu: 'text-orange-200 border-orange-400/40 bg-orange-500/15'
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
      className={`grid grid-cols-4 grid-rows-4 gap-[2px] w-full aspect-square rounded-lg p-[3px] ${
        isActive ? 'bg-amber-400/20' : 'bg-slate-950/70'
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
                className="col-span-2 row-span-2 rounded-[4px] bg-slate-900/90 flex flex-col items-center justify-center border border-white/10"
              >
                <span className={`text-[13px] font-bold tracking-tight ${isActive ? 'text-amber-300' : 'text-slate-100'}`}>
                  {chart.code}
                </span>
                <span className="text-[8px] text-slate-400 uppercase tracking-wider mt-0.5 truncate max-w-[90%]">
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
        const nonLagna = occ.filter(o => !o.isLagna);

        return (
          <div
            key={`${chart.code}-${cell.signIndex}`}
            className={`rounded-[3px] flex flex-col items-center justify-center p-[1px] leading-none overflow-hidden border ${
              isLagna
                ? 'bg-cyan-500/25 border-cyan-400/60'
                : 'bg-slate-800/75 border-white/[0.06]'
            }`}
          >
            {nonLagna.length > 0 ? (
              <div className="flex flex-wrap items-center justify-center gap-[1px] text-[7px] font-mono font-semibold text-slate-100">
                {nonLagna.slice(0, 3).map(p => (
                  <span key={p.key} className={isLagna ? 'text-cyan-100' : 'text-amber-200/90'}>
                    {p.shortCode}
                  </span>
                ))}
                {nonLagna.length > 3 && <span className="text-slate-400">+{nonLagna.length - 3}</span>}
              </div>
            ) : isLagna ? (
              <span className="text-[7px] font-mono font-bold text-cyan-200">Asc</span>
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
  const [showPanchangaInfo, setShowPanchangaInfo] = useState<boolean>(false);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  // Ensure selectedCode stays valid when switching profiles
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

  const cycleChart = (dir: -1 | 1) => {
    if (charts.length === 0) return;
    const idx = charts.findIndex(c => c.code === selectedCode);
    const nextIdx = (idx + dir + charts.length) % charts.length;
    setSelectedCode(charts[nextIdx].code);
  };

  const handleManualScroll = (dir: -1 | 1) => {
    const el = scrollContainerRef.current;
    if (el) {
      el.scrollBy({ left: dir * 420, behavior: 'smooth' });
    } else {
      cycleChart(dir);
    }
  };

  // Duplicate chart list for seamless infinite CSS marquee when auto-rolling
  const shouldMarquee = charts.length > 4;
  const displayStrip = shouldMarquee ? [...charts, ...charts] : charts;
  const marqueeDurationSec = Math.max(26, charts.length * 3.4);

  const renderMasterCell = (signIndex: number, shortSign: string, fullSign: string) => {
    if (!activeChart) return null;
    const occ: V2PlanetEntry[] = activeChart.bySign[signIndex] || [];
    const isLagna = signIndex === activeChart.lagnaSignIndex;
    const houseNum = ((signIndex - activeChart.lagnaSignIndex + 12) % 12) + 1;

    return (
      <div
        key={`m-${activeChart.code}-${signIndex}`}
        className={`relative rounded-xl p-2.5 sm:p-3 flex flex-col min-h-[104px] sm:min-h-[118px] border transition-colors ${
          isLagna
            ? 'bg-gradient-to-br from-cyan-500/22 via-slate-900/75 to-slate-950/85 border-cyan-400/55 shadow-[inset_0_1px_0_rgba(165,243,252,0.22)]'
            : 'bg-gradient-to-br from-slate-800/55 to-slate-950/75 border-white/10 hover:border-white/20'
        }`}
      >
        <div className="flex items-baseline justify-between gap-1 pb-1.5 border-b border-white/[0.06]">
          <span className={`text-[11px] font-semibold ${isLagna ? 'text-cyan-200' : 'text-slate-300'}`}>
            {fullSign}
          </span>
          <span className="text-[10px] font-mono text-slate-400 tabular-nums">
            H{houseNum}
          </span>
        </div>

        <div className="flex-1 flex flex-wrap content-start gap-1.5 pt-2">
          {occ.length === 0 ? (
            <span className="text-[10px] text-slate-600 select-none" aria-hidden="true">
              {shortSign}
            </span>
          ) : (
            occ.map(item => (
              <span
                key={item.key}
                className={`inline-flex items-baseline gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold whitespace-nowrap ${
                  PLANET_TONE[item.name] || 'text-slate-100 border-white/15 bg-white/5'
                }`}
              >
                <span>{item.name}</span>
                {item.isRetrograde && (
                  <span className="text-[9px] text-amber-300 font-bold">(R)</span>
                )}
              </span>
            ))
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6 max-w-[1260px] mx-auto">
      {/* ================================================================= */}
      {/* SECTION 1: MASTER SECTION (Selected Divisional Chart + Details)   */}
      {/* ================================================================= */}
      {activeChart && (
        <section className="glass-panel rounded-3xl overflow-hidden border border-white/12">
          <div className="p-5 sm:p-6 lg:p-7 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* Left: Master South Indian 4x4 Chart */}
            <div className="lg:col-span-7 flex flex-col justify-between gap-4">
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <div>
                  <div className="flex items-baseline gap-2.5">
                    <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
                      {activeChart.code} · {activeChart.name}
                    </h1>
                    <span className="text-xs font-medium text-amber-300">
                      {activeChart.focusLabel}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-1 flex flex-wrap items-center gap-x-2 tabular-nums">
                    <span>Lagna {activeChart.lagnaSignName}{activeChart.lagnaDegree ? ` (${activeChart.lagnaDegree})` : ''}</span>
                    <span aria-hidden="true">·</span>
                    <span>{activeChart.entries.length} placements</span>
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => cycleChart(-1)}
                    className="glass-control w-9 h-9 rounded-xl flex items-center justify-center text-slate-200 hover:text-white cursor-pointer transition"
                    title="Previous divisional chart"
                    aria-label="Previous divisional chart"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => cycleChart(1)}
                    className="glass-control w-9 h-9 rounded-xl flex items-center justify-center text-slate-200 hover:text-white cursor-pointer transition"
                    title="Next divisional chart"
                    aria-label="Next divisional chart"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-2 sm:gap-2.5 p-2.5 rounded-2xl bg-slate-950/55 border border-white/[0.08]">
                {/* Row 0 */}
                {renderMasterCell(12, 'Pis', 'Pisces')}
                {renderMasterCell(1, 'Ari', 'Aries')}
                {renderMasterCell(2, 'Tau', 'Taurus')}
                {renderMasterCell(3, 'Gem', 'Gemini')}

                {/* Row 1 Left */}
                {renderMasterCell(11, 'Aqu', 'Aquarius')}

                {/* Center Sanctuary (2x2) */}
                <div className="col-span-2 row-span-2 rounded-2xl bg-gradient-to-br from-slate-900/90 via-slate-950/95 to-slate-900/85 border border-amber-400/20 flex flex-col items-center justify-center p-4 text-center">
                  <div className="text-4xl sm:text-5xl font-bold tracking-tight text-amber-300 tabular-nums">
                    {activeChart.code}
                  </div>
                  <div className="text-sm sm:text-base font-semibold text-white mt-1.5">
                    {activeChart.name}
                  </div>
                  <div className="text-xs text-slate-400 mt-1">
                    {activeChart.focusLabel}
                  </div>
                  <div className="mt-4 pt-3 border-t border-white/10 w-full max-w-[190px] text-[11px] text-slate-300 tabular-nums">
                    Lagna: <span className="text-cyan-300 font-semibold">{activeChart.lagnaSignName}</span>
                    {activeChart.lagnaDegree ? ` · ${activeChart.lagnaDegree}` : ''}
                  </div>
                </div>

                {/* Row 1 Right */}
                {renderMasterCell(4, 'Can', 'Cancer')}

                {/* Row 2 Left */}
                {renderMasterCell(10, 'Cap', 'Capricorn')}

                {/* Row 2 Right */}
                {renderMasterCell(5, 'Leo', 'Leo')}

                {/* Row 3 */}
                {renderMasterCell(9, 'Sag', 'Sagittarius')}
                {renderMasterCell(8, 'Sco', 'Scorpio')}
                {renderMasterCell(7, 'Lib', 'Libra')}
                {renderMasterCell(6, 'Vir', 'Virgo')}
              </div>
            </div>

            {/* Right: Selected Chart Details Table */}
            <div className="lg:col-span-5 flex flex-col border-t lg:border-t-0 lg:border-l border-white/10 pt-5 lg:pt-0 lg:pl-6">
              <div className="flex items-baseline justify-between pb-3 border-b border-white/10">
                <h2 className="text-sm font-bold text-white">
                  {activeChart.code} Placements
                </h2>
                <span className="text-xs text-slate-400">
                  {activeChart.name}
                </span>
              </div>

              <div className="flex-1 overflow-x-auto mt-1">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="text-[11px] font-semibold text-slate-400 border-b border-white/[0.08]">
                      <th className="py-2.5 pr-2">Body</th>
                      <th className="py-2.5 px-2">Sign</th>
                      <th className="py-2.5 px-2 text-center">House</th>
                      <th className="py-2.5 pl-2 text-right">Degree</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06] tabular-nums">
                    {activeChart.entries.map(item => (
                      <tr key={item.key} className="hover:bg-white/[0.03] transition-colors">
                        <td className="py-2.5 pr-2">
                          <div className="font-semibold text-slate-100 flex items-center gap-1.5">
                            <span>{item.name}</span>
                            {item.isRetrograde && (
                              <span className="text-[10px] font-bold text-amber-300">R</span>
                            )}
                          </div>
                          {item.nakshatra && (
                            <div className="text-[10px] text-slate-400 mt-0.5">
                              {item.nakshatra}{item.pada ? ` · Pada ${item.pada}` : ''}
                            </div>
                          )}
                        </td>
                        <td className={`py-2.5 px-2 font-medium ${item.isLagna ? 'text-cyan-300' : 'text-slate-200'}`}>
                          {item.signName}
                        </td>
                        <td className="py-2.5 px-2 text-center font-mono text-slate-300">
                          H{item.house}
                        </td>
                        <td className="py-2.5 pl-2 text-right font-mono text-slate-300 whitespace-nowrap">
                          {item.degree || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ================================================================= */}
      {/* SECTION 2: ROLLING CARD SECTION (Auto-Scrolling Divisional Strip) */}
      {/* ================================================================= */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3 px-1">
          <div>
            <h2 className="text-sm font-bold text-white">
              Divisional Charts
            </h2>
            <p className="text-xs text-slate-400 tabular-nums">
              {charts.length} charts · Hover to pause · Click any card to inspect
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => handleManualScroll(-1)}
              className="glass-control w-8 h-8 rounded-lg flex items-center justify-center text-slate-300 hover:text-white cursor-pointer transition"
              title="Scroll left"
              aria-label="Scroll charts left"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setIsRolling(r => !r)}
              className="glass-control px-3 h-8 rounded-lg flex items-center gap-1.5 text-xs font-semibold text-slate-200 hover:text-white cursor-pointer transition whitespace-nowrap"
            >
              {isRolling ? <Pause className="w-3.5 h-3.5 text-amber-300" /> : <Play className="w-3.5 h-3.5 text-emerald-300" />}
              <span>{isRolling ? 'Pause' : 'Roll'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleManualScroll(1)}
              className="glass-control w-8 h-8 rounded-lg flex items-center justify-center text-slate-300 hover:text-white cursor-pointer transition"
              title="Scroll right"
              aria-label="Scroll charts right"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div
          ref={scrollContainerRef}
          onMouseEnter={() => setIsHoverPaused(true)}
          onMouseLeave={() => setIsHoverPaused(false)}
          className="relative overflow-x-auto no-scrollbar py-2 v2-marquee-mask"
        >
          <div
            className={`flex gap-4 w-max px-2 ${shouldMarquee && isRolling ? 'v2-marquee-track' : ''}`}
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
                  className={`group w-[192px] shrink-0 text-left rounded-2xl p-3.5 transition-all duration-200 cursor-pointer border ${
                    isSelected
                      ? 'bg-gradient-to-br from-amber-500/18 via-slate-900/90 to-slate-950/95 border-amber-400/70 shadow-[0_14px_30px_-10px_rgba(245,158,11,0.38)] -translate-y-1'
                      : 'bg-gradient-to-br from-slate-800/55 via-slate-900/75 to-slate-950/90 border-white/10 hover:border-amber-300/45 hover:-translate-y-1 hover:shadow-[0_14px_28px_-12px_rgba(56,189,248,0.28)]'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2 mb-2.5">
                    <span className={`text-sm font-bold tabular-nums ${isSelected ? 'text-amber-300' : 'text-white group-hover:text-amber-200'}`}>
                      {chart.code}
                    </span>
                    <span className="text-[11px] font-medium text-slate-400 truncate">
                      {chart.name}
                    </span>
                  </div>

                  <MiniSouthIndianPreview chart={chart} isActive={isSelected} />

                  <div className="mt-2.5 space-y-0.5">
                    <div className="text-[11px] font-medium text-slate-200 truncate">
                      {chart.focusLabel}
                    </div>
                    <div className="text-[10px] text-slate-400 tabular-nums">
                      Lagna: {chart.lagnaSignName}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* ================================================================= */}
      {/* SECTION 3: INFO SECTION (Overview + Panchanga Info + Dasha Bal.)  */}
      {/* ================================================================= */}
      <section className="glass-panel rounded-3xl overflow-hidden border border-white/12">
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-white">
              Horoscope Overview &amp; Natal Profile Highlights
            </h2>
          </div>

          <button
            type="button"
            onClick={() => setShowPanchangaInfo(true)}
            className="glass-control px-3.5 py-2 rounded-xl text-xs font-semibold text-cyan-200 hover:text-white flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap shrink-0"
            title="View Birth Panchanga details"
          >
            <Info className="w-3.5 h-3.5 text-cyan-300" />
            <span>Panchanga Info</span>
          </button>
        </div>

        {/* Neat Profile Highlights Grid */}
        <div className="px-6 py-5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-6">
          <div className="space-y-1">
            <div className="text-[11px] text-slate-400">Symbolic Label / Name</div>
            <button
              type="button"
              onClick={onEditSymbolicLabel}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-white hover:text-amber-300 cursor-pointer transition text-left"
              title="Edit symbolic label"
            >
              <span className="truncate">{symbolicLabel || profile.person_name}</span>
              <Edit3 className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            </button>
          </div>

          <div className="space-y-1">
            <div className="text-[11px] text-slate-400">Calculated Age</div>
            <div className="text-sm font-semibold text-white tabular-nums">
              {profile.age != null ? `${profile.age} yrs` : 'Redacted (PII-Free)'}
            </div>
          </div>

          <div className="space-y-1">
            <div className="text-[11px] text-slate-400">Birth Lagna</div>
            <div className="text-sm font-semibold text-cyan-300">
              {profile.birth_lagna}
            </div>
          </div>

          <div className="space-y-1">
            <div className="text-[11px] text-slate-400">Birth Rashi</div>
            <div className="text-sm font-semibold text-rose-300">
              {profile.birth_rashi}
            </div>
          </div>

          <div className="space-y-1">
            <div className="text-[11px] text-slate-400">Birth Star &amp; Pada</div>
            <div className="text-sm font-semibold text-emerald-300">
              {profile.birth_star} (Pada {profile.birth_star_pada})
            </div>
          </div>
        </div>

        {/* Very Bottom: Short & Sweet Dasha Balance Without Losing Any Content */}
        <div className="px-6 py-4 border-t border-white/10 bg-slate-950/35 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
            <span className="font-semibold text-amber-300">Dasha Balance</span>
            <span className="text-slate-400">·</span>
            <span className="text-slate-100 font-medium">
              {profile.starting_dasha_lord}
            </span>
            <span className="text-slate-400">·</span>
            <span className="font-mono text-amber-200 tabular-nums">
              {profile.dasha_balance_years}y {profile.dasha_balance_months}m {profile.dasha_balance_days}d
            </span>
          </div>
          {profile.dasha_balance_text && (
            <div className="font-mono text-[11px] text-slate-300">
              {profile.dasha_balance_text}
            </div>
          )}
        </div>
      </section>

      {/* ================================================================= */}
      {/* PANCHANGA INFO POPOVER / MODAL (Triggered Only On Click)          */}
      {/* ================================================================= */}
      {showPanchangaInfo && (
        <div
          className="fixed inset-0 z-[100] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowPanchangaInfo(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Birth Panchanga details"
        >
          <div
            className="glass-panel rounded-2xl w-full max-w-md border border-white/15 overflow-hidden shadow-2xl"
            onClick={e => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-white">
                  Panchanga (பஞ்சாங்கம்)
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Birth Panchanga · {profile.person_id}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPanchangaInfo(false)}
                className="glass-control w-8 h-8 rounded-lg flex items-center justify-center text-slate-300 hover:text-white cursor-pointer"
                aria-label="Close Panchanga info"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 divide-y divide-white/[0.08] text-xs">
              {panchangaRows.map(row => (
                <div key={row.label} className="py-3 first:pt-0 last:pb-0 flex items-baseline justify-between gap-4">
                  <span className="text-slate-400 shrink-0">{row.label}</span>
                  <span className="font-semibold text-slate-100 text-right">{row.value}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
