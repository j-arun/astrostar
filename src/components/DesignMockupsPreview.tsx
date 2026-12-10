import React, { useMemo, useState } from 'react';
import {
  Compass,
  CalendarDays,
  BookOpen,
  Layers,
  FileText,
  Sparkles,
  Server,
  Settings,
  User,
  Table,
  Download,
  Eye,
  Image as ImageIcon,
  CheckCircle2,
  ArrowLeft
} from 'lucide-react';
import { NatalPlacement } from '../data/horoscopeData';
import { getStarLordShort } from './RestApiStudio';
import obsidianArtwork from '../assets/images/ui_mockup_obsidian_gold_1796873582218.jpg';
import sapphireArtwork from '../assets/images/ui_mockup_sapphire_platinum_1796873584643.jpg';
import quartzArtwork from '../assets/images/ui_mockup_frosted_quartz_1796873587609.jpg';

type MockupThemeId = 'obsidian' | 'sapphire' | 'quartz';
type PreviewMode = 'interactive' | 'artwork';

interface ChartCellDef {
  r: number;
  c: number;
  signIndex: number;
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
  { r: 3, c: 3, signIndex: 6, tamilName: 'கன்னி', engSign: 'Kanni (Virgo)' }
];

const THEME_OPTIONS: Array<{
  id: MockupThemeId;
  name: string;
  subtitle: string;
  artwork: string;
}> = [
  {
    id: 'obsidian',
    name: 'Option 1 · Obsidian Glass & Satin Gold',
    subtitle: 'Smoked dark frosted glass, sculpted gold 3D bevels, glowing cyan Lagna tile',
    artwork: obsidianArtwork
  },
  {
    id: 'sapphire',
    name: 'Option 2 · Celestial Sapphire & Platinum',
    subtitle: 'Midnight-sapphire acrylic glass layers, brushed metallic 3D table header slabs',
    artwork: sapphireArtwork
  },
  {
    id: 'quartz',
    name: 'Option 3 · Frosted Quartz Daylight & Bronze',
    subtitle: 'Atmospheric daylight pearl glass, extruded white ceramic-glass cards, bronze accents',
    artwork: quartzArtwork
  }
];

interface DesignMockupsPreviewProps {
  activePersonId: string;
  activeSymbolicLabel?: string;
  placements: NatalPlacement[];
  onBackToCharts: () => void;
}

export const DesignMockupsPreview: React.FC<DesignMockupsPreviewProps> = ({
  activePersonId,
  activeSymbolicLabel,
  placements,
  onBackToCharts
}) => {
  const [selectedTheme, setSelectedTheme] = useState<MockupThemeId>('obsidian');
  const [previewMode, setPreviewMode] = useState<PreviewMode>('interactive');
  const [chartType, setChartType] = useState<'D1' | 'D9'>('D1');

  const currentPlacements = useMemo(
    () => placements.filter(p => p.chart_type === chartType),
    [placements, chartType]
  );

  const lagnaPlacement = currentPlacements.find(p => p.body_name === 'Lagna');
  const lagnaSignIndex = useMemo(() => {
    if (!lagnaPlacement) return 9;
    const rName = (lagnaPlacement.rashi_name || '').toLowerCase();
    const cell = SOUTH_INDIAN_CELLS.find(c => {
      const eSign = c.engSign.toLowerCase();
      return rName.includes(eSign.split(' ')[0]) || eSign.includes(rName.split(' ')[0]);
    });
    return cell ? cell.signIndex : 9;
  }, [lagnaPlacement]);

  const isLight = selectedTheme === 'quartz';

  const canvasClass =
    selectedTheme === 'obsidian'
      ? 'glass-obsidian-canvas text-slate-100'
      : selectedTheme === 'sapphire'
      ? 'glass-sapphire-canvas text-slate-100'
      : 'glass-quartz-canvas text-slate-900';

  const panelClass =
    selectedTheme === 'obsidian'
      ? 'glass-obsidian-panel'
      : selectedTheme === 'sapphire'
      ? 'glass-sapphire-panel'
      : 'glass-quartz-panel';

  const headerSlabClass =
    selectedTheme === 'obsidian'
      ? 'glass-obsidian-header-slab'
      : selectedTheme === 'sapphire'
      ? 'glass-sapphire-header-slab'
      : 'glass-quartz-header-slab';

  const navActiveClass =
    selectedTheme === 'obsidian'
      ? 'glass-obsidian-nav-active text-slate-950 font-bold'
      : selectedTheme === 'sapphire'
      ? 'glass-sapphire-nav-active text-amber-200 font-bold'
      : 'glass-quartz-nav-active text-white font-bold';

  const navIdleClass =
    selectedTheme === 'obsidian'
      ? 'glass-obsidian-nav-item text-slate-200 hover:text-white'
      : selectedTheme === 'sapphire'
      ? 'glass-sapphire-nav-item text-sky-100 hover:text-white'
      : 'glass-quartz-nav-item text-slate-700 hover:text-slate-950';

  const activeMeta = THEME_OPTIONS.find(t => t.id === selectedTheme)!;

  return (
    <div className="space-y-5">
      {/* Control Strip */}
      <div className="bg-slate-900/95 border border-amber-500/40 rounded-2xl p-4 sm:p-5 shadow-xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-amber-300">
              UI Redesign Prototype Preview (Review Before Applying)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Previewing live 3D glassmorphic layout options with your actual {activePersonId} data. Header removes Home &amp; Horoscope Engine (keeps only ௐ + Vel Spear), and the 4x4 chart center removes ஓம் முருகா / இராசி கட்டம் text.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center bg-slate-950 p-1 rounded-xl border border-slate-800">
              <button
                type="button"
                onClick={() => setPreviewMode('interactive')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                  previewMode === 'interactive'
                    ? 'bg-amber-500 text-slate-950 shadow'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Live Interactive Mockup</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode('artwork')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                  previewMode === 'artwork'
                    ? 'bg-amber-500 text-slate-950 shadow'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>3 Concept Artworks</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onBackToCharts}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold transition cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to App</span>
            </button>
          </div>
        </div>

        {/* 3 Theme Selector Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {THEME_OPTIONS.map(opt => {
            const isSelected = selectedTheme === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSelectedTheme(opt.id)}
                className={`text-left p-3.5 rounded-xl border transition cursor-pointer ${
                  isSelected
                    ? 'bg-amber-500/15 border-amber-400 shadow-lg shadow-amber-500/10'
                    : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-xs font-bold ${isSelected ? 'text-amber-300' : 'text-slate-200'}`}>
                    {opt.name}
                  </span>
                  {isSelected && <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0" />}
                </div>
                <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">{opt.subtitle}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Mode A: Live Interactive 3D Glassy Prototype */}
      {previewMode === 'interactive' && (
        <div className={`rounded-2xl overflow-hidden border border-slate-700/60 shadow-2xl ${canvasClass}`}>
          {/* Mockup Header: Left = ONLY Om + Spear (no Home), Center = ONLY Om (no Horoscope Engine), Right = Active ID */}
          <div className={`px-5 py-3.5 ${headerSlabClass} grid grid-cols-3 items-center gap-4`}>
            <div className="flex items-center justify-start">
              <div
                className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl ${
                  isLight
                    ? 'bg-amber-500/15 border border-amber-700/30 text-amber-800 shadow-sm'
                    : 'bg-amber-500/15 border border-amber-400/40 text-amber-300 shadow-inner'
                }`}
                title="Lord Muruga's Sacred Vel (Spear) & Om"
              >
                <span className="text-lg font-bold leading-none">ௐ</span>
                <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current">
                  <path d="M12 2 C10 6 7 9 7 13 C7 15.5 9 17 11 17.5 L11 22 L13 22 L13 17.5 C15 17 17 15.5 17 13 C17 9 14 6 12 2 Z M12 5 C13 7.5 14.5 10 14.5 13 C14.5 14.5 13.5 15.5 12 15.8 C10.5 15.5 9.5 14.5 9.5 13 C9.5 10 11 7.5 12 5 Z" />
                </svg>
              </div>
            </div>

            <div className="flex items-center justify-center">
              <span
                className={`text-2xl sm:text-3xl font-extrabold leading-none ${
                  isLight ? 'text-amber-700 drop-shadow-sm' : 'text-amber-300 drop-shadow'
                }`}
              >
                ௐ
              </span>
            </div>

            <div className="flex items-center justify-end">
              <div
                className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-bold ${
                  isLight
                    ? 'bg-white/80 border border-slate-300 text-slate-800 shadow-sm'
                    : 'bg-slate-950/60 border border-amber-400/40 text-amber-200 shadow-inner'
                }`}
              >
                <User className={`w-3.5 h-3.5 ${isLight ? 'text-amber-700' : 'text-amber-400'}`} />
                <span className="whitespace-nowrap">
                  {activeSymbolicLabel ? `${activePersonId} — ${activeSymbolicLabel}` : activePersonId}
                </span>
              </div>
            </div>
          </div>

          {/* Mockup Body: Redrawn 3D Glass Sidebar + Main Glass Workspace */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 p-5">
            {/* Redrawn 3D Glass Navigation Rail */}
            <aside className={`lg:col-span-3 rounded-2xl p-4 space-y-2.5 ${panelClass}`}>
              <div
                className={`px-2 pb-1 text-xs font-semibold ${
                  isLight ? 'text-slate-500' : 'text-slate-400'
                }`}
              >
                Navigation
              </div>
              {[
                { label: 'Chart', icon: Compass, active: true },
                { label: 'Monthly View & Timeline Controls', icon: CalendarDays, active: false },
                { label: 'Natal Dasha Promise', icon: BookOpen, active: false },
                { label: 'Natal v1 Studio', icon: Layers, active: false },
                { label: 'Prediction Studio', icon: FileText, active: false },
                { label: 'Event Manifestation Studio', icon: Sparkles, active: false },
                { label: 'Query Studio', icon: Server, active: false },
                { label: 'Settings', icon: Settings, active: false }
              ].map(item => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.label}
                    className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs transition ${
                      item.active ? navActiveClass : navIdleClass
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        item.active
                          ? isLight
                            ? 'text-white'
                            : selectedTheme === 'obsidian'
                            ? 'text-slate-950'
                            : 'text-amber-300'
                          : isLight
                          ? 'text-amber-700'
                          : 'text-amber-400'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </div>
                );
              })}
            </aside>

            {/* Right Main Viewport: Sculpted 3D Headers + 4x4 Chart + 3D Glass Table */}
            <div className="lg:col-span-9 space-y-5 min-w-0">
              {/* 3D Glass Section Header Ribbon */}
              <div className={`rounded-2xl overflow-hidden ${panelClass}`}>
                <div className={`px-4 py-3 flex flex-wrap items-center justify-between gap-3 ${headerSlabClass}`}>
                  <div className="flex items-center gap-2.5">
                    <Compass className={`w-4 h-4 ${isLight ? 'text-amber-700' : 'text-amber-400'}`} />
                    <span className="text-sm font-bold tracking-tight">
                      1. Chart Visualizer ({chartType} · {chartType === 'D1' ? 'Rashi' : 'Navamsha'})
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div
                      className={`flex items-center p-1 rounded-xl border ${
                        isLight ? 'bg-slate-200/70 border-slate-300' : 'bg-slate-950/60 border-white/10'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setChartType('D1')}
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                          chartType === 'D1'
                            ? navActiveClass
                            : isLight
                            ? 'text-slate-600 hover:text-slate-950'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        D1 Rashi
                      </button>
                      <button
                        type="button"
                        onClick={() => setChartType('D9')}
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                          chartType === 'D9'
                            ? navActiveClass
                            : isLight
                            ? 'text-slate-600 hover:text-slate-950'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        D9 Navamsha
                      </button>
                    </div>
                    <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold ${navActiveClass}`}>
                      <Download className="w-3.5 h-3.5" />
                      <span>Download PDF</span>
                    </span>
                  </div>
                </div>

                {/* Split: 4x4 Glass Chart + Redrawn 3D Glass Table */}
                <div className="p-4 sm:p-5 grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                  {/* 4x4 South Indian 3D Glass Grid */}
                  <div className="xl:col-span-5">
                    <div
                      className={`grid grid-cols-4 grid-rows-4 gap-2 aspect-square p-2.5 rounded-2xl border ${
                        isLight
                          ? 'bg-slate-200/60 border-white shadow-inner'
                          : 'bg-slate-950/55 border-white/10 shadow-inner'
                      }`}
                    >
                      {[0, 1, 2, 3].map(rowIdx =>
                        [0, 1, 2, 3].map(colIdx => {
                          if ((rowIdx === 1 || rowIdx === 2) && (colIdx === 1 || colIdx === 2)) {
                            if (rowIdx === 1 && colIdx === 1) {
                              return (
                                <div
                                  key={`${rowIdx}-${colIdx}`}
                                  className={`col-span-2 row-span-2 rounded-xl flex flex-col items-center justify-center p-3 text-center ${headerSlabClass}`}
                                >
                                  <span
                                    className={`text-2xl font-bold mb-1 ${
                                      isLight ? 'text-amber-700' : 'text-amber-300'
                                    }`}
                                  >
                                    ௐ
                                  </span>
                                  <div className="text-xs font-bold">
                                    {chartType === 'D1' ? 'D1 · Rashi' : 'D9 · Navamsha'}
                                  </div>
                                  <div
                                    className={`text-[11px] font-mono mt-1 ${
                                      isLight ? 'text-slate-600' : 'text-slate-300'
                                    }`}
                                  >
                                    {activeSymbolicLabel ? `${activePersonId} · ${activeSymbolicLabel}` : activePersonId}
                                  </div>
                                </div>
                              );
                            }
                            return null;
                          }

                          const cellDef = SOUTH_INDIAN_CELLS.find(c => c.r === rowIdx && c.c === colIdx);
                          if (!cellDef) return null;
                          const occupants = currentPlacements.filter(p => p.rashi_name === cellDef.engSign);
                          const isLagnaCell = occupants.some(p => p.body_name === 'Lagna');
                          const houseNum = ((cellDef.signIndex - lagnaSignIndex + 12) % 12) + 1;

                          return (
                            <div
                              key={`${rowIdx}-${colIdx}`}
                              className={`rounded-xl p-1.5 flex flex-col justify-between transition ${
                                isLagnaCell
                                  ? isLight
                                    ? 'bg-cyan-50/90 border-2 border-cyan-600 shadow-md'
                                    : 'bg-cyan-950/55 border border-cyan-400/70 shadow-lg shadow-cyan-500/15'
                                  : isLight
                                  ? 'bg-white/75 border border-white shadow-sm'
                                  : 'bg-slate-900/55 border border-white/10 shadow-md'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-1 text-[10px]">
                                <span className={isLight ? 'text-slate-500 font-semibold' : 'text-slate-400 font-semibold'}>
                                  {cellDef.tamilName}
                                </span>
                                <span
                                  className={`font-mono font-bold ${
                                    isLagnaCell
                                      ? isLight
                                        ? 'text-cyan-700'
                                        : 'text-cyan-300'
                                      : isLight
                                      ? 'text-slate-600'
                                      : 'text-slate-400'
                                  }`}
                                >
                                  H{houseNum}
                                </span>
                              </div>
                              <div className="my-auto space-y-0.5">
                                {occupants.slice(0, 3).map(occ => (
                                  <div
                                    key={occ.body_name}
                                    className={`text-[10px] font-bold truncate ${
                                      occ.body_name === 'Lagna'
                                        ? isLight
                                          ? 'text-cyan-800'
                                          : 'text-cyan-300'
                                        : isLight
                                        ? 'text-amber-800'
                                        : 'text-amber-300'
                                    }`}
                                  >
                                    {occ.body_name}
                                    {occ.is_retrograde ? ' (R)' : ''}
                                  </div>
                                ))}
                                {occupants.length > 3 && (
                                  <div className="text-[9px] text-slate-400">+{occupants.length - 3} more</div>
                                )}
                              </div>
                              <div className={`text-[9px] truncate ${isLight ? 'text-slate-400' : 'text-slate-500'}`}>
                                {cellDef.engSign.split(' ')[0]}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>

                  {/* Redrawn 3D Frosted Glass Placements Table */}
                  <div className={`xl:col-span-7 rounded-2xl overflow-hidden ${panelClass}`}>
                    <div className={`px-4 py-3 flex items-center justify-between ${headerSlabClass}`}>
                      <div className="flex items-center gap-2">
                        <Table className={`w-4 h-4 ${isLight ? 'text-amber-700' : 'text-amber-400'}`} />
                        <span className="text-xs sm:text-sm font-bold">
                          3. {chartType} Placements Detail
                        </span>
                      </div>
                      <span className={`text-xs font-mono ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                        {currentPlacements.length} Bodies
                      </span>
                    </div>

                    <div className="overflow-x-auto max-h-[370px] overflow-y-auto">
                      <table className="w-full text-left text-xs">
                        <thead className={`sticky top-0 z-10 ${headerSlabClass}`}>
                          <tr className={isLight ? 'text-slate-700' : 'text-slate-200'}>
                            <th className="py-2.5 px-3 font-bold">Body</th>
                            <th className="py-2.5 px-3 font-bold">Sign</th>
                            <th className="py-2.5 px-3 font-bold text-center">House</th>
                            {chartType === 'D1' && (
                              <>
                                <th className="py-2.5 px-3 font-bold">Star &amp; Pada</th>
                                <th className="py-2.5 px-3 font-bold text-right">Sputa</th>
                              </>
                            )}
                            <th className="py-2.5 px-3 font-bold text-center">Retro</th>
                          </tr>
                        </thead>
                        <tbody
                          className={`divide-y ${
                            isLight ? 'divide-slate-300/60 text-slate-800' : 'divide-white/10 text-slate-200'
                          }`}
                        >
                          {[...currentPlacements]
                            .sort((a, b) => a.house_number - b.house_number)
                            .map(p => (
                              <tr
                                key={p.body_name}
                                className={
                                  isLight
                                    ? 'hover:bg-white/70 transition-colors'
                                    : 'hover:bg-white/5 transition-colors'
                                }
                              >
                                <td className="py-2.5 px-3 font-semibold whitespace-nowrap">
                                  {p.body_name}
                                  {p.body_name === 'Lagna' && (
                                    <span
                                      className={`ml-1.5 text-[10px] font-mono ${
                                        isLight ? 'text-cyan-700' : 'text-cyan-400'
                                      }`}
                                    >
                                      (Asc)
                                    </span>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 whitespace-nowrap">{p.rashi_name}</td>
                                <td
                                  className={`py-2.5 px-3 text-center font-mono font-bold tabular-nums ${
                                    isLight ? 'text-amber-700' : 'text-amber-300'
                                  }`}
                                >
                                  H{p.house_number}
                                </td>
                                {chartType === 'D1' && (
                                  <>
                                    <td className="py-2.5 px-3 whitespace-nowrap">
                                      {p.nakshatra_name
                                        ? `${p.nakshatra_name}${
                                            getStarLordShort(p.nakshatra_name)
                                              ? ` (${getStarLordShort(p.nakshatra_name)})`
                                              : ''
                                          }${p.pada ? ` · P${p.pada}` : ''}`
                                        : '-'}
                                    </td>
                                    <td
                                      className={`py-2.5 px-3 text-right font-mono tabular-nums ${
                                        isLight ? 'text-sky-700' : 'text-cyan-300'
                                      }`}
                                    >
                                      {p.degree_sputa || '-'}
                                    </td>
                                  </>
                                )}
                                <td className="py-2.5 px-3 text-center font-semibold">
                                  {p.is_retrograde ? (
                                    <span className={isLight ? 'text-rose-600' : 'text-rose-400'}>Yes</span>
                                  ) : (
                                    <span className={isLight ? 'text-slate-400' : 'text-slate-500'}>-</span>
                                  )}
                                </td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Mode B: Generated Concept Artworks */}
      {previewMode === 'artwork' && (
        <div className="space-y-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-amber-300">{activeMeta.name}</h3>
              <span className="text-xs text-slate-400">{activeMeta.subtitle}</span>
            </div>
            <div className="rounded-xl overflow-hidden border border-slate-700 bg-slate-950">
              <img
                src={activeMeta.artwork}
                alt={activeMeta.name}
                referrerPolicy="no-referrer"
                className="w-full h-auto object-cover"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {THEME_OPTIONS.map(opt => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSelectedTheme(opt.id)}
                className={`text-left rounded-xl overflow-hidden border transition cursor-pointer bg-slate-900 ${
                  selectedTheme === opt.id ? 'border-amber-400 ring-2 ring-amber-400/30' : 'border-slate-800 hover:border-slate-700'
                }`}
              >
                <img
                  src={opt.artwork}
                  alt={opt.name}
                  referrerPolicy="no-referrer"
                  className="w-full aspect-video object-cover"
                />
                <div className="p-3">
                  <div className="text-xs font-bold text-white">{opt.name}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">{opt.subtitle}</div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
