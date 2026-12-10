import React from 'react';
import type { NatalV1ComputedChart, VargaChartV1 } from '../natal_v1/types';

export interface SouthIndianCellDef {
  r: number;
  c: number;
  signIndex: number;
  shortEn: string;
  tamil: string;
}

export const SOUTH_INDIAN_GRID_CELLS: SouthIndianCellDef[] = [
  { r: 0, c: 0, signIndex: 12, shortEn: 'Pisces', tamil: 'மீனம்' },
  { r: 0, c: 1, signIndex: 1, shortEn: 'Aries', tamil: 'மேஷம்' },
  { r: 0, c: 2, signIndex: 2, shortEn: 'Taurus', tamil: 'ரிஷபம்' },
  { r: 0, c: 3, signIndex: 3, shortEn: 'Gemini', tamil: 'மிதுனம்' },

  { r: 1, c: 0, signIndex: 11, shortEn: 'Aquarius', tamil: 'கும்பம்' },
  { r: 1, c: 3, signIndex: 4, shortEn: 'Cancer', tamil: 'கடகம்' },

  { r: 2, c: 0, signIndex: 10, shortEn: 'Capricorn', tamil: 'மகரம்' },
  { r: 2, c: 3, signIndex: 5, shortEn: 'Leo', tamil: 'சிம்மம்' },

  { r: 3, c: 0, signIndex: 9, shortEn: 'Sagittarius', tamil: 'தனுசு' },
  { r: 3, c: 1, signIndex: 8, shortEn: 'Scorpio', tamil: 'விருச்சிகம்' },
  { r: 3, c: 2, signIndex: 7, shortEn: 'Libra', tamil: 'துலாம்' },
  { r: 3, c: 3, signIndex: 6, shortEn: 'Virgo', tamil: 'கன்னி' }
];

const BODY_SHORT: Record<string, string> = {
  Lagna: 'Asc',
  Sun: 'Su',
  Moon: 'Mo',
  Mars: 'Ma',
  Mercury: 'Me',
  Jupiter: 'Ju',
  Venus: 'Ve',
  Saturn: 'Sa',
  Rahu: 'Ra',
  Ketu: 'Ke',
  Mandi: 'Md'
};

function shortDegree(degStr: string): string {
  // Turns 16° 33' 12" into 16°33' for compact South Indian cell display
  const m = degStr.match(/^(\d+°)\s*(\d+')/);
  return m ? `${m[1]}${m[2]}` : degStr;
}

interface SouthIndianChartCardProps {
  varga: VargaChartV1;
  chart: NatalV1ComputedChart;
  compact?: boolean;
  profileCode?: string;
  symbolicLabel?: string;
  onSelectChart?: (code: string) => void;
}

export function SouthIndianChartCard({
  varga,
  chart,
  compact = false,
  profileCode,
  symbolicLabel,
  onSelectChart
}: SouthIndianChartCardProps) {
  const cellMap = new Map<string, SouthIndianCellDef>();
  for (const c of SOUTH_INDIAN_GRID_CELLS) {
    cellMap.set(`${c.r},${c.c}`, c);
  }

  const isD1 = varga.code === 'D1';

  const getCellItems = (signIndex: number) => {
    const items: Array<{ label: string; sub?: string; kind: 'lagna' | 'moon' | 'retro' | 'mandi' | 'normal' }> = [];
    if (varga.lagnaSignIndex === signIndex) {
      items.push({
        label: compact ? 'Asc' : 'Lagna (Asc)',
        sub: shortDegree(varga.lagnaDegStr),
        kind: 'lagna'
      });
    }

    const houseData = varga.houses.find(h => h.signIndex === signIndex);
    if (houseData) {
      for (const b of houseData.bodies) {
        const isMoon = b.body === 'Moon';
        const isMandi = b.body === 'Mandi';
        const d1Body = isD1 ? chart.d1Bodies[b.body] : undefined;
        const combTag = d1Body?.isCombust ? ' [C]' : '';
        const vargTag = isD1 && d1Body?.isVargottama ? ' [V]' : '';
        const retroTag = b.isRetrograde ? ' (R)' : '';

        items.push({
          label: `${compact ? (BODY_SHORT[b.body] || b.body) : b.body}${retroTag}${combTag}${vargTag}`,
          sub: compact ? shortDegree(b.degStr) : b.degStr,
          kind: isMandi ? 'mandi' : b.isRetrograde ? 'retro' : isMoon ? 'moon' : 'normal'
        });
      }
    }
    return items;
  };

  return (
    <div className="glass-panel rounded-2xl overflow-hidden">
      {/* Chart Header */}
      <div className="glass-header-slab px-3.5 py-2.5 flex items-center justify-between gap-2">
        <div className="min-w-0 flex items-center gap-1.5 flex-wrap">
          <span className="text-xs font-mono font-semibold text-amber-700 dark:text-amber-300">{varga.code}</span>
          <span className="text-slate-400 dark:text-slate-500">·</span>
          <span className="text-xs font-semibold text-slate-900 dark:text-white">{varga.name}</span>
          {(symbolicLabel || profileCode) && !compact && (
            <span className="ml-1 text-[11px] text-amber-800 dark:text-amber-200 font-medium truncate max-w-[200px]">
              · {symbolicLabel ? `${symbolicLabel}${profileCode ? ` (${profileCode})` : ''}` : profileCode}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
            Asc: {varga.lagnaSign.split(' ')[0]} {shortDegree(varga.lagnaDegStr)}
          </span>
          {onSelectChart && (
            <button
              type="button"
              onClick={() => onSelectChart(varga.code)}
              className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 hover:underline cursor-pointer whitespace-nowrap"
            >
              Inspect
            </button>
          )}
        </div>
      </div>

      {/* 4x4 Fixed South Indian Rashi Grid */}
      <div className="p-2.5">
        <div className="glass-chart-grid grid grid-cols-4 gap-1.5 p-1.5 rounded-xl">
          {[0, 1, 2, 3].map(r =>
            [0, 1, 2, 3].map(c => {
              // Center 2x2 merged box rendered at (1,1)
              if (r === 1 && c === 1) {
                return (
                  <div
                    key="center"
                    className="col-span-2 row-span-2 glass-header-slab rounded-xl p-2.5 flex flex-col items-center justify-center text-center"
                  >
                    <div className="text-sm font-bold text-amber-700 dark:text-amber-300 font-mono">{varga.code}</div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-white mt-0.5">{varga.name}</div>
                    {(symbolicLabel || profileCode) && (
                      <div className="mt-1 text-[11px] font-semibold text-amber-800 dark:text-amber-200 max-w-full truncate">
                        {symbolicLabel || profileCode}
                      </div>
                    )}
                    <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                      Lagna: {varga.lagnaSign.split(' ')[0]}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-700 dark:text-slate-200">
                      {shortDegree(varga.lagnaDegStr)}
                    </div>
                    {isD1 && (
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                        {chart.ephemeris.planets['Moon'].nakshatra} P{chart.ephemeris.planets['Moon'].pada}
                      </div>
                    )}
                  </div>
                );
              }
              if ((r === 1 && c === 2) || (r === 2 && c === 1) || (r === 2 && c === 2)) {
                return null;
              }

              const cell = cellMap.get(`${r},${c}`);
              if (!cell) return null;

              const houseNum = ((cell.signIndex - varga.lagnaSignIndex + 12) % 12) + 1;
              const isLagnaCell = houseNum === 1;
              const items = getCellItems(cell.signIndex);

              return (
                <div
                  key={`${r}-${c}`}
                  className={`${compact ? 'min-h-[82px] p-1.5' : 'min-h-[118px] p-2'} rounded-xl flex flex-col justify-between ${
                    isLagnaCell ? 'glass-chart-cell-lagna' : 'glass-chart-cell'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 border-b border-slate-300/50 dark:border-white/10 pb-0.5 mb-1">
                    <span className="text-[10px] font-medium text-slate-600 dark:text-slate-300 truncate">
                      {compact ? cell.shortEn.slice(0, 3) : `${cell.shortEn} (${cell.tamil})`}
                    </span>
                    <span
                      className={`text-[10px] font-mono tabular-nums shrink-0 ${
                        isLagnaCell ? 'text-cyan-800 dark:text-cyan-200 font-bold' : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      H{houseNum}
                    </span>
                  </div>

                  <div className="space-y-0.5 flex-1">
                    {items.map((it, idx) => (
                      <div
                        key={idx}
                        className={`flex items-baseline justify-between gap-1 font-mono tabular-nums leading-tight ${
                          compact ? 'text-[10px]' : 'text-[11px]'
                        }`}
                      >
                        <span
                          className={
                            it.kind === 'lagna'
                              ? 'text-cyan-800 dark:text-cyan-300 font-semibold'
                              : it.kind === 'retro'
                              ? 'text-rose-700 dark:text-rose-300 font-medium'
                              : it.kind === 'moon'
                              ? 'text-amber-700 dark:text-amber-300 font-medium'
                              : it.kind === 'mandi'
                              ? 'text-slate-500 dark:text-slate-400'
                              : 'text-slate-900 dark:text-slate-100'
                          }
                        >
                          {it.label}
                        </span>
                        {it.sub && <span className="text-[10px] text-slate-500 dark:text-slate-400 shrink-0">{it.sub}</span>}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

export function D1VerificationPanel({ chart }: { chart: NatalV1ComputedChart }) {
  const eph = chart.ephemeris;
  const lagnaIdx = eph.lagna.signIndex;
  const moonIdx = eph.planets['Moon'].signIndex;

  const formatLocalHr = (hrFloat: number) => {
    const norm = ((hrFloat % 24) + 24) % 24;
    const h = Math.floor(norm);
    const mFloat = (norm - h) * 60;
    const m = Math.floor(mFloat);
    const s = Math.round((mFloat - m) * 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const orderedRows = [
    { kind: 'anchor' as const, body: 'Lagna', pos: eph.lagna },
    ...['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn', 'Rahu', 'Ketu'].map(g => ({
      kind: 'graha' as const,
      body: g,
      pos: eph.planets[g]
    })),
    { kind: 'anchor' as const, body: 'Mandi', pos: eph.mandi }
  ];

  return (
    <div className="space-y-5">
      {/* Astronomical & Panchanga Verification Summary */}
      <div className="glass-panel grid grid-cols-1 md:grid-cols-3 gap-3 rounded-2xl p-4 text-xs">
        <div className="space-y-1">
          <div className="text-slate-600 dark:text-slate-400 font-medium">Lagna & Ayanamsa</div>
          <div className="text-slate-900 dark:text-white font-semibold">
            {eph.lagna.signName} · <span className="font-mono tabular-nums text-amber-700 dark:text-amber-300">{eph.lagna.degStr}</span>
          </div>
          <div className="text-slate-600 dark:text-slate-400 font-mono tabular-nums">
            {eph.lagna.nakshatra} (P{eph.lagna.pada}) · {eph.ayanamsaMode.toUpperCase()} {eph.ayanamsaStr}
          </div>
        </div>

        <div className="space-y-1">
          <div className="text-slate-600 dark:text-slate-400 font-medium">Janma Rashi & Nakshatra</div>
          <div className="text-slate-900 dark:text-white font-semibold">
            {eph.planets['Moon'].signName} · <span className="font-mono tabular-nums text-cyan-700 dark:text-cyan-300">{eph.planets['Moon'].degStr}</span>
          </div>
          <div className="text-slate-600 dark:text-slate-400 font-mono tabular-nums">
            {eph.planets['Moon'].nakshatra} (P{eph.planets['Moon'].pada}, Lord: {eph.planets['Moon'].nakshatraLord})
          </div>
        </div>

        <div className="space-y-1">
          <div className="text-slate-600 dark:text-slate-400 font-medium">Birth Time Basis & Dasha Balance</div>
          <div className="text-slate-900 dark:text-white font-semibold">
            {chart.dashaBalance.startingMdLord} ·{' '}
            <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-300">
              {chart.dashaBalance.balanceYears}y {chart.dashaBalance.balanceMonths}m {chart.dashaBalance.balanceDays}d
            </span>
          </div>
          <div className="text-slate-600 dark:text-slate-400 font-mono tabular-nums">
            Sunrise {formatLocalHr(eph.sunriseLocalHour)} · Sunset {formatLocalHr(eph.sunsetLocalHour)} · {eph.isDayBirth ? 'Day' : 'Night'} · {eph.varaLord}/{eph.horaLord}
          </div>
        </div>
      </div>

      {/* Complete D1 Placements Verification Table */}
      <div className="glass-panel rounded-2xl overflow-hidden">
        <div className="glass-header-slab px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-bold text-slate-900 dark:text-white">D1 Complete Verification Table (Lagna, 9 Grahas & Mandi)</h4>
          <span className="text-xs text-slate-600 dark:text-slate-300 font-mono">
            Node Mode: {eph.nodeMode.toUpperCase()} · Sripati MC: {eph.bhavaCusps[9]?.signName.split(' ')[0]} {eph.bhavaCusps[9]?.degStr}
          </span>
        </div>

        <div className="glass-table-wrap overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead className="glass-thead text-slate-700 dark:text-slate-200">
              <tr>
                <th className="py-3 px-3 font-bold">Body</th>
                <th className="py-3 px-2 font-bold">Rashi (Sign)</th>
                <th className="py-3 px-2 font-bold">Deg in Sign</th>
                <th className="py-3 px-2 font-bold text-right">Sidereal Lon</th>
                <th className="py-3 px-2 font-bold">House (L/M/BC)</th>
                <th className="py-3 px-2 font-bold">Nakshatra & Pada</th>
                <th className="py-3 px-2 font-bold text-right">Speed (°/d)</th>
                <th className="py-3 px-2 font-bold">Dignity & Flags</th>
                <th className="py-3 px-2 font-bold">Owns / Nature</th>
                <th className="py-3 px-3 font-bold">SAV/BAV · Aspects · Avastha</th>
              </tr>
            </thead>
            <tbody className="glass-tbody">
              {orderedRows.map(row => {
                const pos = row.pos;
                const hL = ((pos.signIndex - lagnaIdx + 12) % 12) + 1;
                const hM = ((pos.signIndex - moonIdx + 12) % 12) + 1;

                if (row.kind === 'anchor') {
                  return (
                    <tr key={row.body}>
                      <td className="py-2.5 px-3 font-semibold text-amber-700 dark:text-amber-300 whitespace-nowrap">{row.body}</td>
                      <td className="py-2.5 px-2 text-slate-800 dark:text-slate-200 whitespace-nowrap">{pos.signName}</td>
                      <td className="py-2.5 px-2 font-mono tabular-nums text-slate-900 dark:text-white whitespace-nowrap">{pos.degStr}</td>
                      <td className="py-2.5 px-2 font-mono tabular-nums text-right text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {pos.siderealLon.toFixed(4)}°
                      </td>
                      <td className="py-2.5 px-2 font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        L{hL} / M{hM}
                      </td>
                      <td className="py-2.5 px-2 text-slate-800 dark:text-slate-200 whitespace-nowrap">
                        {pos.nakshatra} P{pos.pada} <span className="text-slate-500 dark:text-slate-400">({pos.nakshatraLord})</span>
                      </td>
                      <td className="py-2.5 px-2 font-mono tabular-nums text-right text-slate-400 dark:text-slate-500">—</td>
                      <td className="py-2.5 px-2 text-slate-600 dark:text-slate-400">
                        {row.body === 'Lagna' ? 'Ascendant' : 'Upagraha'}
                      </td>
                      <td className="py-2.5 px-2 text-slate-400 dark:text-slate-500">—</td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                        SAV {chart.ashtakavarga.savBySign[pos.signIndex]}
                      </td>
                    </tr>
                  );
                }

                const d1 = chart.d1Bodies[row.body];
                const flags: string[] = [d1.dignity];
                if (d1.isRetrograde) flags.push('Retrograde (R)');
                if (d1.isCombust && d1.combustGapStr) flags.push(`Combust (${d1.combustGapStr})`);
                if (d1.isVargottama) flags.push('Vargottama');
                if (d1.hasNeechaBhanga) flags.push('Neecha Bhanga');

                return (
                  <tr key={row.body}>
                    <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                      {row.body}
                      {d1.isRetrograde && <span className="ml-1 text-rose-600 dark:text-rose-400 font-mono">(R)</span>}
                    </td>
                    <td className="py-2.5 px-2 text-slate-800 dark:text-slate-200 whitespace-nowrap">{pos.signName}</td>
                    <td className="py-2.5 px-2 font-mono tabular-nums text-amber-800 dark:text-amber-200 whitespace-nowrap">{pos.degStr}</td>
                    <td className="py-2.5 px-2 font-mono tabular-nums text-right text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {pos.siderealLon.toFixed(4)}°
                    </td>
                    <td className="py-2.5 px-2 font-mono tabular-nums text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      L{d1.hLagna} / M{d1.hMoon} / BC{d1.bhavaChalitHouse}
                    </td>
                    <td className="py-2.5 px-2 text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      {pos.nakshatra} P{pos.pada} <span className="text-slate-500 dark:text-slate-400">({pos.nakshatraLord})</span>
                    </td>
                    <td
                      className={`py-2.5 px-2 font-mono tabular-nums text-right whitespace-nowrap ${
                        pos.speedDegPerDay < 0 ? 'text-rose-700 dark:text-rose-300' : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {pos.speedDegPerDay >= 0 ? `+${pos.speedDegPerDay.toFixed(3)}` : pos.speedDegPerDay.toFixed(3)}
                    </td>
                    <td className="py-2.5 px-2 text-slate-800 dark:text-slate-200">
                      <div className="flex flex-wrap gap-1">
                        <span>{flags.join(' · ')}</span>
                      </div>
                    </td>
                    <td className="py-2.5 px-2 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {d1.ownedHousesL.length ? `L${d1.ownedHousesL.join(',L')}` : 'Node'} · {d1.functionalNature}
                    </td>
                    <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">
                      <div>
                        <span className="font-mono tabular-nums">
                          SAV {d1.savAtSeat}
                          {d1.bavAtSeat !== null ? `/BAV ${d1.bavAtSeat}` : ''}
                        </span>
                        <span className="mx-1.5 text-slate-400 dark:text-slate-600">|</span>
                        <span className="font-mono">Aspects L{d1.aspectTargetsL.join(',L')}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {d1.baladiAvastha} · {d1.jagradadiAvastha}
                        {d1.conjunctWith.length ? ` · Conj: ${d1.conjunctWith.join(', ')}` : ''}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Sripati Bhava Cusps Verification Row */}
      <div className="glass-panel rounded-2xl p-4">
        <div className="text-xs font-bold text-slate-900 dark:text-white mb-2">Sripati Bhava Chalit House Cusps (Bhava Madhya)</div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs font-mono tabular-nums">
          {eph.bhavaCusps.map(c => (
            <div key={c.house} className="glass-control rounded-xl px-2.5 py-1.5">
              <div className="text-amber-700 dark:text-amber-300 font-semibold">BC{c.house}</div>
              <div className="text-slate-800 dark:text-slate-200 truncate">{c.signName.split(' ')[0]} {c.degStr}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
