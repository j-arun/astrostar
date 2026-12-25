import React, { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  Sparkles,
  X
} from 'lucide-react';
import { MONTH_NAMES } from '../components/MonthlyTransitView';

export interface MonthlyShiftPanelItem {
  graha_key: string;
  sign_index: number;
  sign_name: string;
  start_day: number;
  end_day: number;
  is_retrograde: boolean;
  motion_type: 'Normal' | 'Vakra' | 'Adisara';
  is_exalted: boolean;
}

export interface V2MonthlyShiftsPanelProps {
  year: number;
  month: number; // 0..11
  selectedDay: number;
  natalLagnaIdx: number;
  natalRashiIdx: number;
  shifts: MonthlyShiftPanelItem[];
  grahaSymbol: Record<string, string>;
  grahaAccentText: Record<string, string>;
  isOpen: boolean;
  onToggleOpen: (open: boolean) => void;
  onSelectDay: (day: number) => void;
}

export const V2MonthlyShiftsPanel: React.FC<V2MonthlyShiftsPanelProps> = ({
  year,
  month,
  selectedDay,
  natalLagnaIdx,
  natalRashiIdx,
  shifts,
  grahaSymbol,
  grahaAccentText,
  isOpen,
  onToggleOpen,
  onSelectDay
}) => {
  const [isRolling, setIsRolling] = useState<boolean>(true);
  const [isHoverPaused, setIsHoverPaused] = useState<boolean>(false);
  const [inspectedKey, setInspectedKey] = useState<string | null>(null);

  const monthShort = MONTH_NAMES[month].slice(0, 3);
  const shouldMarquee = isRolling && inspectedKey === null && shifts.length >= 4;
  const displayShifts = shouldMarquee
    ? [
        ...shifts.map(item => ({ item, copyIdx: 0 })),
        ...shifts.map(item => ({ item, copyIdx: 1 }))
      ]
    : shifts.map(item => ({ item, copyIdx: 0 }));

  const durationSec = Math.max(36, shifts.length * 4.5);

  const handleCardClick = (item: MonthlyShiftPanelItem) => {
    const key = `${item.graha_key}-${item.sign_index}-${item.start_day}`;
    setIsRolling(false);
    setInspectedKey(prev => (prev === key ? null : key));
    onSelectDay(item.start_day);
  };

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => onToggleOpen(true)}
        className="fixed left-0 top-1/2 -translate-y-1/2 z-50 rounded-r-2xl border border-l-0 border-white/25 bg-gradient-to-b from-[#2f4582]/92 to-[#18264e]/95 hover:from-[#3d569c]/95 hover:to-[#1f3164]/98 backdrop-blur-xl text-white shadow-[8px_8px_28px_rgba(2,6,23,0.55)] px-2 py-4 flex flex-col items-center gap-2 cursor-pointer transition group"
        title={`Show Monthly Shifts for ${MONTH_NAMES[month]} ${year}`}
        aria-label="Show Monthly Shifts panel"
      >
        <ChevronRight className="w-3.5 h-3.5 text-[#ffe082] group-hover:translate-x-0.5 transition-transform" />
        <Sparkles className="w-3.5 h-3.5 text-[#ffe082]" />
        <span className="text-[10px] font-bold tracking-[0.18em] uppercase text-sky-100 [writing-mode:vertical-rl] rotate-180">
          Monthly Shifts
        </span>
      </button>
    );
  }

  return (
    <aside
      aria-label="Monthly Shifts and Retrogrades Panel"
      className="fixed top-0 left-0 bottom-0 z-50 w-[290px] sm:w-[320px] v2-twilight-canvas border-r border-white/20 shadow-[18px_0_48px_rgba(2,6,23,0.62)] flex flex-col text-white"
    >
      {/* Top Panel Header */}
      <div className="px-3.5 py-3 border-b border-white/[0.14] flex items-center justify-between gap-2 shrink-0 bg-[#182652]/50 backdrop-blur-md">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-bold text-white leading-tight">
            <Sparkles className="w-3.5 h-3.5 text-[#ffe082] shrink-0" />
            <span className="truncate">Monthly Shifts</span>
          </div>
          <div className="text-[10px] text-sky-100/70 tabular-nums mt-0.5">
            {MONTH_NAMES[month]} {year} · {shifts.length} {shifts.length === 1 ? 'shift' : 'shifts'}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {shifts.length >= 4 && (
            <button
              type="button"
              onClick={() => {
                setIsRolling(prev => {
                  const next = !prev;
                  if (next) setInspectedKey(null);
                  return next;
                });
              }}
              className={`h-7 px-2.5 rounded-lg border text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer transition ${
                isRolling && inspectedKey === null
                  ? 'bg-[#ffd56b]/20 border-[#ffd56b]/50 text-[#ffe082] hover:bg-[#ffd56b]/30'
                  : 'bg-emerald-400/20 border-emerald-300/50 text-emerald-100 hover:bg-emerald-400/30'
              }`}
              title={isRolling && inspectedKey === null ? 'Stop moving cards' : 'Resume moving cards'}
            >
              {isRolling && inspectedKey === null ? (
                <>
                  <Pause className="w-3 h-3" />
                  <span>Stop</span>
                </>
              ) : (
                <>
                  <Play className="w-3 h-3" />
                  <span>Move</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => onToggleOpen(false)}
            className="h-7 w-7 rounded-lg bg-white/[0.10] hover:bg-white/[0.20] border border-white/[0.16] flex items-center justify-center text-white cursor-pointer transition"
            title="Hide Monthly Shifts panel"
            aria-label="Hide Monthly Shifts panel"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Subtle status / hint bar */}
      <div className="px-3.5 py-1.5 border-b border-white/[0.08] bg-[#121e42]/45 text-[9.5px] text-sky-100/70 flex items-center justify-between gap-2 shrink-0">
        <span>
          {inspectedKey !== null
            ? 'Stopped · Click card to close'
            : shifts.length === 0
            ? 'Steady month'
            : shouldMarquee
            ? isHoverPaused
              ? 'Paused on hover'
              : 'Moving shifts · Hover or click'
            : 'Click any shift to jump'}
        </span>
        <span className="shrink-0 flex items-center gap-1.5">
          <span className="text-[#ffd56b]">★ Exalt</span>
          <span className="opacity-35">·</span>
          <span>(R) Retro</span>
        </span>
      </div>

      {/* Full-Height Vertical Cards Viewport */}
      <div
        onMouseEnter={() => setIsHoverPaused(true)}
        onMouseLeave={() => setIsHoverPaused(false)}
        className={`flex-1 min-h-0 px-2.5 py-2 ${
          shouldMarquee ? 'overflow-hidden v2-vertical-marquee-mask' : 'overflow-y-auto'
        }`}
      >
        {shifts.length === 0 ? (
          <div className="rounded-xl bg-white/[0.05] border border-white/[0.10] p-3.5 text-[11px] text-sky-100/75 leading-relaxed">
            Steady month — no major sign ingresses, exaltations, or retrograde stations.
          </div>
        ) : (
          <div
            className={`flex flex-col gap-2 ${shouldMarquee ? 'v2-vertical-marquee-track' : ''}`}
            style={
              shouldMarquee
                ? {
                    animationDuration: `${durationSec}s`,
                    animationPlayState: isHoverPaused ? 'paused' : 'running'
                  }
                : undefined
            }
          >
            {displayShifts.map(({ item, copyIdx }) => {
              const key = `${item.graha_key}-${item.sign_index}-${item.start_day}`;
              const isInspected = inspectedKey === key;
              const isActiveRange = selectedDay >= item.start_day && selectedDay <= item.end_day;
              const hL = ((item.sign_index - natalLagnaIdx + 12) % 12) + 1;
              const hM = ((item.sign_index - natalRashiIdx + 12) % 12) + 1;
              const durationDays = item.end_day - item.start_day + 1;

              return (
                <button
                  key={`${key}-${copyIdx}`}
                  type="button"
                  aria-hidden={copyIdx > 0}
                  tabIndex={copyIdx > 0 ? -1 : 0}
                  onClick={() => handleCardClick(item)}
                  className={`w-full text-left rounded-xl p-2.5 transition-all cursor-pointer border ${
                    isInspected
                      ? 'bg-[#1a2c5f]/92 border-[#ffd56b]/80 ring-1 ring-[#ffd56b]/45 shadow-lg'
                      : isActiveRange
                      ? 'bg-[#213772]/82 border-[#8ad4ff]/65 ring-1 ring-[#8ad4ff]/30'
                      : 'v2-rolling-tile border-white/[0.14] hover:border-white/[0.32]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-white/[0.10]">
                    <span
                      className={`text-xs font-bold flex items-center gap-1.5 ${
                        grahaAccentText[item.graha_key] || 'text-white'
                      }`}
                    >
                      <span className="text-sm leading-none">{grahaSymbol[item.graha_key] || '•'}</span>
                      <span>{item.graha_key}</span>
                    </span>

                    <span className="text-[10px] font-mono text-[#ffe082] tabular-nums shrink-0">
                      {monthShort} {item.start_day}
                      {item.end_day !== item.start_day ? `–${item.end_day}` : ''}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-white font-semibold truncate">
                      → {item.sign_name.split(' ')[0]}
                    </span>
                    <span className="font-mono text-[9.5px] text-sky-200/80 shrink-0 tabular-nums">
                      H{hL} · M{hM} · {durationDays}d
                    </span>
                  </div>

                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    {item.is_retrograde && (
                      <span className="px-1.5 py-0.5 rounded bg-rose-400/20 border border-rose-300/40 text-[9.5px] font-semibold text-rose-100">
                        Retrograde (R)
                      </span>
                    )}
                    {item.motion_type === 'Adisara' && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-400/20 border border-amber-300/40 text-[9.5px] font-semibold text-amber-100">
                        Adisara (Fast)
                      </span>
                    )}
                    {item.is_exalted && (
                      <span className="px-1.5 py-0.5 rounded bg-[#ffd56b]/20 border border-[#ffd56b]/45 text-[9.5px] font-semibold text-[#ffe082]">
                        ★ Exalted
                      </span>
                    )}
                    {!item.is_retrograde && item.motion_type !== 'Adisara' && !item.is_exalted && (
                      <span className="px-1.5 py-0.5 rounded bg-white/[0.08] border border-white/[0.14] text-[9.5px] font-medium text-sky-100/85">
                        Sign Ingress
                      </span>
                    )}
                    {isInspected && (
                      <span className="ml-auto text-sky-200/75" aria-hidden="true">
                        <X className="w-3 h-3" />
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
};
