import React, { useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  X
} from 'lucide-react';
import { MONTH_NAMES, SOUTH_INDIAN_SIGNS } from '../components/MonthlyTransitView';
import {
  getMoonPadasForIstDay,
  getMoonPhaseForDate,
  type MoonPadaSpanIST
} from '../data/transitEphemeris';

interface MoonDayPadaGroup {
  signIndex: number;
  signName: string;
  houseFromLagna: number;
  houseFromMoon: number;
  nakshatraName: string;
  nakshatraLord: string;
  padas: MoonPadaSpanIST[];
}

interface MoonDayCardData {
  day: number;
  dayMonthLabel: string; // e.g. "10/12"
  phase: 'Waxing' | 'Waning';
  illuminationPct: number;
  groups: MoonDayPadaGroup[];
  allPadas: MoonPadaSpanIST[];
}

export interface V2MoonTransitTickerPanelProps {
  year: number;
  month: number; // 0..11
  daysInMonth: number;
  selectedDay: number;
  natalLagnaIdx: number;
  natalRashiIdx: number;
  isOpen: boolean;
  onToggleOpen: (open: boolean) => void;
  onSelectDay: (day: number) => void;
}

function shortSign(signIndex: number): string {
  const def = SOUTH_INDIAN_SIGNS.find(s => s.index === signIndex);
  return def ? def.eng.split(' ')[0] : `Sign ${signIndex}`;
}

function cleanTimeLabel(label: string): string {
  // "02:05 PM" -> "2:05 PM", "12:30 PM" -> "12:30 PM"
  return label.replace(/^0/, '');
}

function formatCompactPadaTime(
  p: MoonPadaSpanIST,
  currentDayIstLabel: string
): string {
  const startClock = cleanTimeLabel(p.fromIstTime);
  const endClock = cleanTimeLabel(p.toIstTime);
  const startsEarlier = p.fromIstDate !== currentDayIstLabel;
  const endsLater = p.toIstDate !== currentDayIstLabel;

  const startPart = startsEarlier ? `←${startClock}` : startClock;
  const endPart = endsLater ? `${endClock}→` : endClock;

  const startMeridiem = p.fromIstTime.endsWith('AM') ? 'AM' : 'PM';
  const endMeridiem = p.toIstTime.endsWith('AM') ? 'AM' : 'PM';

  if (!startsEarlier && !endsLater && startMeridiem === endMeridiem) {
    const startNoAmPm = startClock.replace(/\s*(AM|PM)$/i, '');
    return `${startNoAmPm}–${endClock}`;
  }

  return `${startPart}–${endPart}`;
}

export const V2MoonTransitTickerPanel: React.FC<V2MoonTransitTickerPanelProps> = ({
  year,
  month,
  daysInMonth,
  selectedDay,
  natalLagnaIdx,
  natalRashiIdx,
  isOpen,
  onToggleOpen,
  onSelectDay
}) => {
  const [isRolling, setIsRolling] = useState<boolean>(true);
  const [isHoverPaused, setIsHoverPaused] = useState<boolean>(false);
  const [inspectedDay, setInspectedDay] = useState<number | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const monthShort = MONTH_NAMES[month].slice(0, 3);
  const monthNumPadded = String(month + 1).padStart(2, '0');

  const dayCards: MoonDayCardData[] = useMemo(() => {
    const list: MoonDayCardData[] = [];
    for (let d = 1; d <= daysInMonth; d++) {
      const padas = getMoonPadasForIstDay(year, month, d);
      // Sample midday IST (06:30 UTC) for phase
      const phaseInfo = getMoonPhaseForDate(new Date(Date.UTC(year, month, d, 6, 30, 0)));
      const groups: MoonDayPadaGroup[] = [];

      for (const p of padas) {
        const last = groups[groups.length - 1];
        if (last && last.signIndex === p.signIndex && last.nakshatraName === p.nakshatraName) {
          last.padas.push(p);
        } else {
          groups.push({
            signIndex: p.signIndex,
            signName: shortSign(p.signIndex),
            houseFromLagna: ((p.signIndex - natalLagnaIdx + 12) % 12) + 1,
            houseFromMoon: ((p.signIndex - natalRashiIdx + 12) % 12) + 1,
            nakshatraName: p.nakshatraName,
            nakshatraLord: p.nakshatraLord,
            padas: [p]
          });
        }
      }

      list.push({
        day: d,
        dayMonthLabel: `${String(d).padStart(2, '0')}/${monthNumPadded}`,
        phase: phaseInfo.phase,
        illuminationPct: phaseInfo.illuminationPct,
        groups,
        allPadas: padas
      });
    }
    return list;
  }, [year, month, daysInMonth, natalLagnaIdx, natalRashiIdx, monthNumPadded]);

  const inspectedCard = useMemo(
    () => (inspectedDay !== null ? dayCards.find(c => c.day === inspectedDay) || null : null),
    [dayCards, inspectedDay]
  );

  const shouldMarquee = isRolling && inspectedDay === null && dayCards.length >= 2;
  const displayCards = shouldMarquee
    ? [
        ...dayCards.map(card => ({ card, copyIdx: 0 })),
        ...dayCards.map(card => ({ card, copyIdx: 1 }))
      ]
    : dayCards.map(card => ({ card, copyIdx: 0 }));

  // Calm, readable vertical scroll speed (~4.2s per day)
  const durationSec = Math.max(80, dayCards.length * 4.2);

  const handleCardClick = (day: number) => {
    setIsRolling(false);
    setInspectedDay(prev => (prev === day ? null : day));
    onSelectDay(day);
  };

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => onToggleOpen(true)}
        className="fixed right-0 top-1/2 -translate-y-1/2 z-50 rounded-l-2xl border border-r-0 border-white/25 bg-gradient-to-b from-[#2f4582]/92 to-[#18264e]/95 hover:from-[#3d569c]/95 hover:to-[#1f3164]/98 backdrop-blur-xl text-white shadow-[-8px_8px_28px_rgba(2,6,23,0.55)] px-2 py-4 flex flex-col items-center gap-2 cursor-pointer transition group"
        title={`Show Moon Transits for ${MONTH_NAMES[month]} ${year}`}
        aria-label="Show Moon Transits panel"
      >
        <ChevronLeft className="w-3.5 h-3.5 text-sky-200 group-hover:-translate-x-0.5 transition-transform" />
        <span className="text-base leading-none drop-shadow-[0_0_6px_rgba(255,255,255,0.65)]">☽</span>
        <span className="text-[10px] font-bold tracking-[0.18em] uppercase text-sky-100 [writing-mode:vertical-rl] rotate-180">
          Moon Transits
        </span>
      </button>
    );
  }

  return (
    <aside
      aria-label="Monthly Moon Transits Panel"
      className="fixed top-0 right-0 bottom-0 z-50 w-[300px] sm:w-[332px] v2-twilight-canvas border-l border-white/20 shadow-[-18px_0_48px_rgba(2,6,23,0.62)] flex flex-col text-white"
    >
      {/* Top Panel Header */}
      <div className="px-3.5 py-3 border-b border-white/[0.14] flex items-center justify-between gap-2 shrink-0 bg-[#182652]/50 backdrop-blur-md">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-bold text-white leading-tight">
            <span className="text-sm leading-none">☽</span>
            <span className="truncate">Moon Transits</span>
            <span className="text-[10px] font-mono font-normal text-sky-200/75">IST</span>
          </div>
          <div className="text-[10px] text-sky-100/70 tabular-nums mt-0.5">
            {MONTH_NAMES[month]} {year} · {dayCards.length} days
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setIsRolling(prev => {
                const next = !prev;
                if (next) setInspectedDay(null);
                return next;
              });
            }}
            className={`h-7 px-2.5 rounded-lg border text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer transition ${
              isRolling && inspectedDay === null
                ? 'bg-[#ffd56b]/20 border-[#ffd56b]/50 text-[#ffe082] hover:bg-[#ffd56b]/30'
                : 'bg-emerald-400/20 border-emerald-300/50 text-emerald-100 hover:bg-emerald-400/30'
            }`}
            title={isRolling && inspectedDay === null ? 'Stop moving cards' : 'Resume moving cards'}
          >
            {isRolling && inspectedDay === null ? (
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

          <button
            type="button"
            onClick={() => onToggleOpen(false)}
            className="h-7 w-7 rounded-lg bg-white/[0.10] hover:bg-white/[0.20] border border-white/[0.16] flex items-center justify-center text-white cursor-pointer transition"
            title="Hide Moon Transits panel"
            aria-label="Hide Moon Transits panel"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Subtle status / hint bar */}
      <div className="px-3.5 py-1.5 border-b border-white/[0.08] bg-[#121e42]/45 text-[9.5px] text-sky-100/70 flex items-center justify-between gap-2 shrink-0">
        <span>
          {inspectedDay !== null
            ? `Stopped · Inspecting ${String(inspectedDay).padStart(2, '0')}/${monthNumPadded}`
            : !isRolling
            ? 'Stopped · Scroll or click a day'
            : isHoverPaused
            ? 'Paused on hover'
            : 'Moving daily cards · Hover or click'}
        </span>
        <span className="flex items-center gap-1.5 shrink-0">
          <span title="Waxing Moon (Shukla Paksha)">☽ Wax</span>
          <span className="opacity-35">·</span>
          <span title="Waning Moon (Krishna Paksha)">☾ Wan</span>
        </span>
      </div>

      {/* Full-Height Vertical Moving Cards Viewport */}
      <div
        ref={scrollRef}
        onMouseEnter={() => setIsHoverPaused(true)}
        onMouseLeave={() => setIsHoverPaused(false)}
        className={`flex-1 min-h-0 px-2.5 py-2 ${
          shouldMarquee ? 'overflow-hidden v2-vertical-marquee-mask' : 'overflow-y-auto'
        }`}
      >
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
          {displayCards.map(({ card, copyIdx }) => {
            const isSelected = card.day === selectedDay;
            const isInspected = card.day === inspectedDay;
            const currentDayIstLabel = `${monthShort} ${card.day}`;

            return (
              <button
                key={`${card.day}-${copyIdx}`}
                type="button"
                aria-hidden={copyIdx > 0}
                tabIndex={copyIdx > 0 ? -1 : 0}
                onClick={() => handleCardClick(card.day)}
                className={`w-full text-left rounded-xl p-2.5 transition-all cursor-pointer border ${
                  isInspected
                    ? 'bg-[#1a2c5f]/92 border-[#ffd56b]/80 ring-1 ring-[#ffd56b]/45 shadow-lg'
                    : isSelected
                    ? 'bg-[#213772]/82 border-[#8ad4ff]/70 ring-1 ring-[#8ad4ff]/35'
                    : 'v2-rolling-tile border-white/[0.14] hover:border-white/[0.32]'
                }`}
              >
                {/* Row 1: DD/MM + Waxing/Waning Moon Symbol */}
                <div className="flex items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-white/[0.10]">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono font-bold text-white tabular-nums">
                      {card.dayMonthLabel}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9.5px] font-bold leading-none ${
                        card.phase === 'Waxing'
                          ? 'bg-white text-slate-950 shadow-[0_0_8px_rgba(255,255,255,0.4)]'
                          : 'bg-[#0b1224] text-sky-100 border border-sky-200/35'
                      }`}
                    >
                      <span className="text-[10.5px] leading-none">
                        {card.phase === 'Waxing' ? '☽' : '☾'}
                      </span>
                      <span>{card.phase === 'Waxing' ? 'Waxing' : 'Waning'}</span>
                    </span>
                  </div>
                  <span className="text-[9.5px] font-mono text-sky-100/65 tabular-nums">
                    {card.illuminationPct}%
                  </span>
                </div>

                {/* Row 2+: Sign (House) - Nakshatra (Lord) - Padas & IST Times */}
                <div className="space-y-1.5">
                  {card.groups.map((grp, idx) => (
                    <div
                      key={`${grp.signIndex}-${grp.nakshatraName}-${idx}`}
                      className={idx > 0 ? 'pt-1.5 border-t border-white/[0.07]' : ''}
                    >
                      <div className="flex items-baseline justify-between gap-1.5 text-[11px] leading-snug">
                        <div className="truncate">
                          <span className="font-bold text-[#ffe082]">{grp.signName}</span>
                          <span className="text-white/40 mx-1">–</span>
                          <span className="font-semibold text-white">{grp.nakshatraName}</span>{' '}
                          <span className="text-sky-200/80 text-[10px]">({grp.nakshatraLord})</span>
                        </div>
                        <span className="text-[9px] font-mono text-sky-200/70 shrink-0 tabular-nums">
                          H{grp.houseFromLagna}
                        </span>
                      </div>

                      <div className="mt-1 flex flex-wrap gap-1">
                        {grp.padas.map(p => (
                          <span
                            key={p.globalPadaIndex}
                            className="inline-flex items-center gap-1 rounded-md bg-white/[0.07] border border-white/[0.10] px-1.5 py-0.5 text-[9.5px] font-mono text-sky-50/95 tabular-nums leading-tight"
                          >
                            <strong className="text-[#9ce0ff]">P{p.pada}</strong>
                            <span className="text-white/85">
                              {formatCompactPadaTime(p, currentDayIstLabel)}
                            </span>
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Pinned Day Inspector Drawer (when user stops & clicks a card to inspect) */}
      {inspectedCard && (
        <div className="shrink-0 border-t border-[#ffd56b]/40 bg-[#0d1736]/95 backdrop-blur-xl px-3.5 py-3 space-y-2 max-h-[235px] overflow-y-auto">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-[#ffe082]">
              <span>Inspect · {inspectedCard.dayMonthLabel}/{year}</span>
              <span className="text-[10px] font-normal text-sky-200/80">
                {inspectedCard.phase === 'Waxing' ? '☽ Waxing' : '☾ Waning'} ({inspectedCard.illuminationPct}%)
              </span>
            </div>
            <button
              type="button"
              onClick={() => setInspectedDay(null)}
              className="w-6 h-6 rounded-md bg-white/[0.10] hover:bg-white/[0.20] flex items-center justify-center text-white cursor-pointer"
              aria-label="Close day inspector"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-1.5">
            {inspectedCard.allPadas.map(p => {
              const signName = shortSign(p.signIndex);
              const hL = ((p.signIndex - natalLagnaIdx + 12) % 12) + 1;
              const hM = ((p.signIndex - natalRashiIdx + 12) % 12) + 1;
              return (
                <div
                  key={`ins-${p.globalPadaIndex}`}
                  className="rounded-lg bg-white/[0.06] border border-white/[0.12] px-2.5 py-1.5 text-[10px] tabular-nums"
                >
                  <div className="flex items-center justify-between gap-2 font-semibold text-white">
                    <span>
                      {signName} · {p.nakshatraName} ({p.nakshatraLord}) ·{' '}
                      <span className="text-[#9ce0ff]">P{p.pada}</span>
                    </span>
                    <span className="font-mono text-[9px] text-sky-200/75">
                      H{hL} · M{hM}
                    </span>
                  </div>
                  <div className="font-mono text-[9.5px] text-sky-100/75 mt-0.5">
                    {p.fromIstFull} → {p.toIstFull} IST
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </aside>
  );
};
