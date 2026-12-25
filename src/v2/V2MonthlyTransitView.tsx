import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Target,
  Volume2,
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
import { V2MoonTransitTickerPanel } from './V2MoonTransitTickerPanel';
import { V2MonthlyShiftsPanel } from './V2MonthlyShiftsPanel';
import {
  computeIncomingAspectsOnSign,
  getOverlayPredictionProvider,
  pickReferenceUtcMsForOverlay,
  runOverlaySpeakerVerdict
} from './overlaySpeakerService';
import {
  V2OverlaySpeakerBubble,
  type OverlaySpeakerBubbleState
} from './V2OverlaySpeakerBubble';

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

const PLANET_CODE_3: Record<string, string> = {
  Sun: 'SUN',
  Moon: 'MON',
  Mars: 'MAR',
  Mercury: 'MER',
  Jupiter: 'JUP',
  Venus: 'VEN',
  Saturn: 'SAT',
  Rahu: 'RAH',
  Ketu: 'KET'
};

function getThreeLetterPlanetCode(lord: string): string {
  const clean = cleanNatalPlanetName(lord) || lord;
  return PLANET_CODE_3[clean] || clean.slice(0, 3).toUpperCase();
}

function formatOrdinalDay(day: number): string {
  const mod100 = day % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${day}th`;
  switch (day % 10) {
    case 1:
      return `${day}st`;
    case 2:
      return `${day}nd`;
    case 3:
      return `${day}rd`;
    default:
      return `${day}th`;
  }
}

function formatDashaRoleStamp(spans: MonthlyDashaSpan[]): string {
  if (spans.length === 0) return '—';
  if (spans.length === 1) return getThreeLetterPlanetCode(spans[0].lord);
  return spans
    .map((sp, idx) => {
      const code = getThreeLetterPlanetCode(sp.lord);
      return idx < spans.length - 1 ? `${code} (to ${formatOrdinalDay(sp.endDay)})` : code;
    })
    .join(' → ');
}

function formatDashaRoleTooltip(role: string, spans: MonthlyDashaSpan[], monthName: string): string {
  if (spans.length === 0) return `${role}: —`;
  if (spans.length === 1) return `${role}: ${spans[0].lord}`;
  return `${role}: ${spans
    .map((sp, idx) =>
      idx < spans.length - 1
        ? `${sp.lord} up to ${formatOrdinalDay(sp.endDay)}`
        : `${sp.lord} (remaining ${monthName})`
    )
    .join(', then ')}`;
}

interface OverlayMovingStripProps {
  role: OverlayRole;
  year: number;
  monthIndex: number;
  daysInMonth: number;
  spans: MonthlyDashaSpan[];
  items: MonthlyOverlayCardItem[];
  natalD1Placements: any[];
  natalLagnaIdx: number;
  natalRashiIdx: number;
  activeSpeakerId: string | null;
  activeSpeakerStatus: 'loading' | 'speaking' | 'done' | 'error' | null;
  onSelectOverlay: (item: MonthlyOverlayCardItem) => void;
  onSpeakOverlay: (item: MonthlyOverlayCardItem, starMoonOn: boolean, trioOn: boolean) => void;
}

const ROLE_ACTIVE_CARD_CLS: Record<OverlayRole, { card: string; switchBg: string; box: string; accent: string }> = {
  MD: {
    card: 'bg-gradient-to-br from-[#4d3f1d]/95 via-[#2e3561]/95 to-[#1f2c58]/95 border border-[#ffd56b]/90 ring-2 ring-[#ffd56b]/55 shadow-[0_0_26px_rgba(255,213,107,0.34),inset_0_1px_0_rgba(255,255,255,0.35)]',
    switchBg: 'bg-[#ffd56b]',
    box: 'bg-[#ffd56b]/15 border-[#ffd56b]/45 text-[#fff1c2]',
    accent: 'text-[#ffe082]'
  },
  AD: {
    card: 'bg-gradient-to-br from-[#1b4a72]/95 via-[#253a6e]/95 to-[#1c2b59]/95 border border-[#8ad4ff]/90 ring-2 ring-[#8ad4ff]/55 shadow-[0_0_26px_rgba(138,212,255,0.34),inset_0_1px_0_rgba(255,255,255,0.35)]',
    switchBg: 'bg-[#8ad4ff]',
    box: 'bg-[#8ad4ff]/15 border-[#8ad4ff]/45 text-[#dff3ff]',
    accent: 'text-[#9ce0ff]'
  },
  PD: {
    card: 'bg-gradient-to-br from-[#164b47]/95 via-[#213a67]/95 to-[#1b2a54]/95 border border-emerald-300/90 ring-2 ring-emerald-300/55 shadow-[0_0_26px_rgba(110,231,183,0.32),inset_0_1px_0_rgba(255,255,255,0.35)]',
    switchBg: 'bg-emerald-300',
    box: 'bg-emerald-400/15 border-emerald-300/45 text-emerald-100',
    accent: 'text-emerald-200'
  }
};

const OverlayMovingStrip: React.FC<OverlayMovingStripProps> = ({
  role,
  year,
  monthIndex,
  daysInMonth,
  spans,
  items,
  natalD1Placements,
  natalLagnaIdx,
  natalRashiIdx,
  activeSpeakerId,
  activeSpeakerStatus,
  onSelectOverlay,
  onSpeakOverlay
}) => {
  const meta = ROLE_META[role];
  const activeStyle = ROLE_ACTIVE_CARD_CLS[role];
  const [isRolling, setIsRolling] = useState<boolean>(true);
  const [isHoverPaused, setIsHoverPaused] = useState<boolean>(false);
  const [starMoonIds, setStarMoonIds] = useState<Record<string, boolean>>({});
  const [trioIds, setTrioIds] = useState<Record<string, boolean>>({});
  const scrollerRef = useRef<HTMLDivElement | null>(null);

  const primaryLordSummary = spans
    .map(s => (s.natalSignName ? `${s.lord} (${s.natalSignName})` : s.lord))
    .join(' · ');

  const anyTriggered = items.some(it => Boolean(starMoonIds[it.id]) || Boolean(trioIds[it.id]));
  const shouldMarquee = items.length >= 2 && isRolling && !anyTriggered;
  const repeatCount = items.length >= 4 ? 2 : items.length >= 2 ? 4 : 1;
  const displayCards = shouldMarquee
    ? Array.from({ length: repeatCount }).flatMap((_, copyIdx) =>
        items.map(item => ({ item, copyIdx }))
      )
    : items.map(item => ({ item, copyIdx: 0 }));

  const durationSec = Math.max(22, items.length * 8);

  const scrollByDir = (dir: -1 | 1) => {
    const el = scrollerRef.current;
    if (el) el.scrollBy({ left: dir * 304, behavior: 'smooth' });
  };

  const toggleStarMoon = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setStarMoonIds(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const toggleTrio = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setTrioIds(prev => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="v2-main-chart-stage rounded-2xl p-3 sm:p-4 space-y-2.5">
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
          {anyTriggered && (
            <span className="text-[10px] font-semibold text-[#ffe082]">
              · Check switch ON
            </span>
          )}
        </div>

        {items.length >= 2 && (
          <button
            type="button"
            onClick={() => setIsRolling(r => !r)}
            className="px-2.5 py-1 rounded-lg bg-white/[0.10] hover:bg-white/[0.18] border border-white/[0.14] text-[10.5px] font-semibold text-white flex items-center gap-1 cursor-pointer transition whitespace-nowrap"
          >
            {isRolling && !anyTriggered ? (
              <Pause className="w-3 h-3 text-[#ffd56b]" />
            ) : (
              <Play className="w-3 h-3 text-emerald-300" />
            )}
            <span>{isRolling && !anyTriggered ? 'Pause' : anyTriggered ? 'Paused' : 'Roll'}</span>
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
                className="absolute left-0 top-1/2 -translate-y-1/2 z-10 w-6 h-12 rounded-md bg-[#181d29]/80 hover:bg-[#181d29]/95 border border-white/15 flex items-center justify-center text-white cursor-pointer transition"
                aria-label={`Scroll ${meta.title} left`}
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => scrollByDir(1)}
                className="absolute right-0 top-1/2 -translate-y-1/2 z-10 w-6 h-12 rounded-md bg-[#181d29]/80 hover:bg-[#181d29]/95 border border-white/15 flex items-center justify-center text-white cursor-pointer transition"
                aria-label={`Scroll ${meta.title} right`}
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          <div
            ref={scrollerRef}
            onMouseEnter={() => setIsHoverPaused(true)}
            onMouseLeave={() => setIsHoverPaused(false)}
            className={`overflow-x-auto no-scrollbar py-1.5 ${items.length >= 2 ? 'px-7 v2-marquee-mask' : 'px-0.5'}`}
          >
            <div
              className={`flex gap-3 w-max ${shouldMarquee ? 'v2-marquee-track' : ''}`}
              style={
                shouldMarquee
                  ? {
                      animationDuration: `${durationSec}s`,
                      animationPlayState: isHoverPaused ? 'paused' : 'running'
                    }
                  : undefined
              }
            >
              {displayCards.map(({ item, copyIdx }) => {
                const starMoonOn = Boolean(starMoonIds[item.id]);
                const trioOn = Boolean(trioIds[item.id]);
                const isExpanded = starMoonOn || trioOn;
                const hasTrioHit = item.trioHits.length > 0;
                const isTrioGlow = trioOn && hasTrioHit;

                const isSpeakerLoading = activeSpeakerId === item.id && activeSpeakerStatus === 'loading';
                const isSpeakerPlaying = activeSpeakerId === item.id && activeSpeakerStatus === 'speaking';

                const targetJumpDay =
                  trioOn && item.trioHits.length > 0
                    ? item.trioHits[0].startDay
                    : starMoonOn && item.moonAssociations.length > 0
                    ? Math.min(
                        daysInMonth,
                        Math.max(1, new Date(item.moonAssociations[0].startUtcMs + 5.5 * 3600 * 1000).getUTCDate())
                      )
                    : isExpanded && item.starHits.length > 0
                    ? item.starHits[0].startDay
                    : item.startDay;

                // Lazily compute incoming aspects ONLY when expanded
                const incomingAspects = isExpanded
                  ? computeIncomingAspectsOnSign({
                      targetSignIndex: item.natalSignIndex,
                      refUtcMs: pickReferenceUtcMsForOverlay(item, year, monthIndex, starMoonOn, trioOn),
                      placements: natalD1Placements,
                      natalLagnaIdx,
                      natalRashiIdx,
                      excludeTransitGraha: item.graha,
                      excludeNatalLord: item.lord
                    })
                  : [];

                return (
                  <div
                    key={`${item.id}-${copyIdx}`}
                    role="button"
                    aria-hidden={copyIdx > 0}
                    tabIndex={copyIdx > 0 ? -1 : 0}
                    onClick={() => onSelectOverlay({ ...item, startDay: targetJumpDay })}
                    onKeyDown={e => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectOverlay({ ...item, startDay: targetJumpDay });
                      }
                    }}
                    className={`w-[288px] shrink-0 rounded-2xl p-3.5 text-left transition-all duration-200 cursor-pointer flex flex-col gap-2 ${
                      isTrioGlow
                        ? 'bg-gradient-to-br from-[#5c4514]/95 via-[#2e3866]/95 to-[#163d4a]/95 border border-[#ffe082] ring-2 ring-[#ffe082]/75 shadow-[0_0_32px_rgba(255,213,107,0.45),inset_0_1px_0_rgba(255,255,255,0.45)]'
                        : isExpanded
                        ? activeStyle.card
                        : `v2-rolling-tile ${meta.cardGlowCls} hover:-translate-y-0.5`
                    }`}
                    title={`Click to jump to ${MONTH_NAMES[monthIndex]} ${targetJumpDay} and highlight ${item.graha}'s Drishti`}
                  >
                    {/* Header Row: Transiting Graha + Days Pill + Speaker Button */}
                    <div className="flex items-center justify-between gap-2 leading-none">
                      <span
                        className={`text-sm font-bold flex items-center gap-1.5 ${
                          isExpanded ? 'text-white' : GRAHA_ACCENT_TEXT[item.graha] || 'text-white'
                        }`}
                      >
                        <span className="text-base leading-none">{GRAHA_SYMBOL[item.graha] || '•'}</span>
                        <span>{item.graha}</span>
                        {item.hasRetrograde && (
                          <sup className="text-[9px] font-bold text-[#ffd56b]">R</sup>
                        )}
                      </span>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={`text-[10px] font-mono font-bold tabular-nums px-1.5 py-0.5 rounded border ${meta.badgeCls}`}
                        >
                          {item.days}d
                        </span>

                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            onSpeakOverlay(item, starMoonOn, trioOn);
                          }}
                          aria-label={`Speak prediction for ${item.graha} over ${item.lord}`}
                          title="Speak overlay verdict with current switches and incoming aspects"
                          className={`w-7 h-7 rounded-full border flex items-center justify-center cursor-pointer transition ${
                            isSpeakerPlaying
                              ? 'bg-[#ffd56b] text-slate-950 border-white shadow-[0_0_14px_rgba(255,213,107,0.85)] animate-pulse'
                              : isSpeakerLoading
                              ? 'bg-sky-400/30 text-sky-100 border-sky-300/60'
                              : 'bg-white/[0.12] hover:bg-white/[0.24] text-sky-100 border-white/25'
                          }`}
                        >
                          {isSpeakerLoading ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Volume2 className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Body: Over MD/AD/PD Lord + Natal Star badge */}
                    <div className="flex items-center justify-between gap-2 text-xs leading-snug">
                      <span className={isExpanded ? 'text-white font-medium' : 'text-white/95'}>
                        Over{' '}
                        <span className={`font-bold ${meta.pillTextCls}`}>
                          {item.role} · {item.lord}
                        </span>
                      </span>
                      {item.natalNakshatra && (
                        <span
                          className={`text-[10px] truncate ${
                            isExpanded ? 'text-white font-semibold' : 'text-sky-100/70'
                          }`}
                        >
                          ★ {item.natalNakshatra}
                          {item.natalPada ? ` P${item.natalPada}` : ''}
                        </span>
                      )}
                    </div>

                    {/* Sign & Bhava Span */}
                    <div
                      className={`flex items-center justify-between gap-2 pt-1.5 border-t text-[10.5px] tabular-nums ${
                        isExpanded
                          ? 'border-white/25 text-white/95'
                          : 'border-white/[0.10] text-sky-100/75'
                      }`}
                    >
                      <span className="truncate font-mono">
                        {formatDaySpanShort(monthIndex, item.startDay, item.endDay, daysInMonth)}
                      </span>
                      <span className="shrink-0 font-mono font-semibold text-white/90">
                        H{item.houseFromLagna} · M{item.houseFromMoon}
                      </span>
                    </div>

                    <div
                      className={`text-[10.5px] truncate ${
                        isExpanded ? 'text-white/85' : 'text-sky-100/65'
                      }`}
                    >
                      {item.natalSignName} · {item.houseFromLagnaName}
                    </div>

                    {/* Two Clean Toggle Switches: Star + Moon | Trio */}
                    <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/[0.12]">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={starMoonOn}
                          aria-label={`Toggle Star + Moon check for ${item.graha} over ${item.lord}`}
                          onClick={e => toggleStarMoon(e, item.id)}
                          className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                            starMoonOn
                              ? `${activeStyle.switchBg} border-white/60 shadow-[0_0_8px_rgba(255,255,255,0.3)]`
                              : 'bg-white/[0.14] border-white/25 hover:bg-white/[0.22]'
                          }`}
                        >
                          <span
                            className={`inline-block h-3 w-3 rounded-full bg-white shadow transition-transform duration-200 ${
                              starMoonOn ? 'translate-x-[13px]' : 'translate-x-[1px]'
                            }`}
                          />
                        </button>
                        <span className={`text-[10px] font-semibold ${starMoonOn ? 'text-white' : 'text-sky-100/75'}`}>
                          Star + Moon
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <span className={`text-[10px] font-semibold ${trioOn ? 'text-[#ffe082]' : 'text-sky-100/75'}`}>
                          Trio
                        </span>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={trioOn}
                          aria-label={`Toggle same-star Trio combo check for ${item.graha}, Moon, and ${item.lord}`}
                          onClick={e => toggleTrio(e, item.id)}
                          className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                            trioOn
                              ? 'bg-[#ffd56b] border-white/70 shadow-[0_0_10px_rgba(255,213,107,0.6)]'
                              : 'bg-white/[0.14] border-white/25 hover:bg-white/[0.22]'
                          }`}
                        >
                          <span
                            className={`inline-block h-3 w-3 rounded-full bg-white shadow transition-transform duration-200 ${
                              trioOn ? 'translate-x-[13px]' : 'translate-x-[1px]'
                            }`}
                          />
                        </button>
                      </div>
                    </div>

                    {/* Expanded Details Panel (Star+Moon and/or Trio + Incoming Aspects) */}
                    {isExpanded && (
                      <div className={`mt-0.5 rounded-xl border px-2.5 py-2 space-y-2 text-[10px] ${activeStyle.box}`}>
                        {/* Switch 1: Star + Moon (Nakshatra-level, no Pada gate) */}
                        {starMoonOn && (
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-1 font-bold tracking-wide uppercase text-[9.5px]">
                              <span className={activeStyle.accent}>
                                ★ Star + Moon (Nakshatra)
                              </span>
                              <span className="text-[9px] font-mono opacity-80">IST</span>
                            </div>

                            {!item.natalNakshatra ? (
                              <p className="text-[10px] opacity-85 leading-snug">
                                Natal nakshatra data unavailable for {item.lord}.
                              </p>
                            ) : item.starHits.length === 0 ? (
                              <p className="text-[10px] opacity-90 leading-snug">
                                Normal trigger — Moon and {item.graha} sit separately ({item.graha} does not cross natal{' '}
                                <strong>{item.natalNakshatra}</strong> this month).
                              </p>
                            ) : (
                              <>
                                {item.starHits.map((hit, idx) => (
                                  <div key={`star-${idx}`} className="font-mono text-[10px] leading-snug tabular-nums">
                                    <span className="font-sans font-semibold text-white">
                                      On {item.natalNakshatra}
                                      {item.natalNakshatraLord ? ` (${item.natalNakshatraLord})` : ''}:
                                    </span>
                                    <div className="text-white/95 mt-0.5">
                                      {hit.isFullMonth
                                        ? `All ${MONTH_NAMES[monthIndex].slice(0, 3)}`
                                        : `${hit.compactRange}${hit.clippedStart ? ' (from prev mo)' : ''}${hit.clippedEnd ? ' (into next mo)' : ''}`}
                                    </div>
                                  </div>
                                ))}

                                {item.moonAssociations.length === 0 ? (
                                  <div className="rounded-lg px-2 py-1.5 bg-white/[0.06] border border-white/15 text-[9.5px] text-sky-100/85 leading-snug">
                                    Normal trigger — Moon and {item.graha} sit separately (no Moon sit / 7th aspect in this crossing).
                                  </div>
                                ) : (
                                  <div className="space-y-1">
                                    {item.moonAssociations.map((m, mIdx) => (
                                      <div
                                        key={`moon-assoc-${mIdx}`}
                                        className="rounded-lg px-2 py-1.5 border bg-sky-300/15 border-sky-200/45 text-white text-[9.5px] leading-snug"
                                      >
                                        <div className="flex items-center justify-between gap-1 font-semibold">
                                          <span className="inline-flex items-center gap-1">
                                            <span
                                              className={`inline-flex items-center justify-center w-3.5 h-3.5 rounded-full text-[9px] leading-none ${
                                                m.phase === 'Waxing'
                                                  ? 'bg-white text-slate-950'
                                                  : 'bg-[#0b1224] text-sky-100 border border-sky-200/40'
                                              }`}
                                              title={`${m.phase} Moon`}
                                            >
                                              {m.phase === 'Waxing' ? '☽' : '☾'}
                                            </span>
                                            <span>{m.label}</span>
                                          </span>
                                          <span className="text-[9px] font-mono text-sky-200/85">
                                            {m.moonSignName}
                                          </span>
                                        </div>
                                        <div className="font-mono text-[9.5px] text-white/95 tabular-nums mt-0.5">
                                          {m.compactRange}
                                        </div>
                                        <div className="truncate mt-0.5 text-[9px] text-sky-100/85">
                                          {m.nakshatras.join(' → ')}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </>
                            )}
                          </div>
                        )}

                        {/* Switch 2: Trio (Same-Star Triple Lock) */}
                        {trioOn && (
                          <div className={starMoonOn ? 'pt-1.5 border-t border-white/15 space-y-1.5' : 'space-y-1.5'}>
                            <div className="flex items-center justify-between gap-1 font-bold tracking-wide uppercase text-[9.5px]">
                              <span className="text-[#ffe082]">
                                ✦ Trio · Same Star Lock
                              </span>
                              {hasTrioHit ? (
                                <span className="px-1.5 py-0.5 rounded bg-[#ffd56b] text-slate-950 text-[8.5px] font-extrabold">
                                  TRIO
                                </span>
                              ) : (
                                <span className="text-[9px] font-normal normal-case text-sky-100/70">No hit</span>
                              )}
                            </div>

                            {hasTrioHit ? (
                              <div className="space-y-1">
                                {item.trioHits.map((tw, tIdx) => (
                                  <div
                                    key={`trio-${tIdx}`}
                                    className="rounded-lg px-2.5 py-2 border border-[#ffe082]/75 bg-gradient-to-r from-[#ffd56b]/25 via-[#8ad4ff]/15 to-[#ffd56b]/25 text-white shadow-[0_0_14px_rgba(255,213,107,0.28)]"
                                  >
                                    <div className="flex items-center justify-between gap-1 text-[9.5px] font-bold">
                                      <span className="inline-flex items-center gap-1">
                                        <span
                                          className={`inline-flex items-center justify-center w-3.5 h-3.5 rounded-full text-[9px] leading-none ${
                                            tw.phase === 'Waxing'
                                              ? 'bg-white text-slate-950'
                                              : 'bg-[#0b1224] text-sky-100 border border-sky-200/40'
                                          }`}
                                          title={`${tw.phase} Moon`}
                                        >
                                          {tw.phase === 'Waxing' ? '☽' : '☾'}
                                        </span>
                                        <span>
                                          {item.graha} + Moon + {item.lord}
                                        </span>
                                      </span>
                                    </div>
                                    <div className="text-[9.5px] text-[#ffe082] font-semibold mt-0.5">
                                      All in ★ {tw.nakshatraName}
                                    </div>
                                    <div className="font-mono text-[9.5px] text-white tabular-nums mt-0.5">
                                      {tw.compactRange} IST
                                    </div>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <div className="rounded-lg px-2 py-1.5 bg-white/[0.06] border border-white/15 text-[9.5px] text-sky-100/85 leading-snug">
                                No Trio — Moon is in a different Nakshatra during {item.graha}&apos;s crossing.
                              </div>
                            )}
                          </div>
                        )}

                        {/* Keep glittering Exact P# highlight when available */}
                        {item.padaHits.length > 0 && item.natalPada && (
                          <div className="v2-exact-pada-glitter rounded-lg px-2.5 py-2 leading-snug">
                            <div className="relative z-10 flex items-center gap-1.5 mb-0.5">
                              <Sparkles className="w-3.5 h-3.5 text-[#fff0a6] shrink-0 drop-shadow-[0_0_6px_rgba(255,240,166,0.9)]" />
                              <span className="text-[10px] font-sans font-extrabold uppercase tracking-wider text-[#fff4c2] drop-shadow-[0_0_8px_rgba(255,224,130,0.75)]">
                                Exact P{item.natalPada}
                              </span>
                            </div>
                            <div className="relative z-10 font-mono text-[10.5px] font-bold text-white tabular-nums drop-shadow-[0_0_8px_rgba(255,255,255,0.5)]">
                              {item.padaHits.map(ph => ph.compactRange).join(' · ')}
                            </div>
                          </div>
                        )}

                        {/* Incoming Aspects / Drishti on Combo House */}
                        <div className="pt-1.5 border-t border-white/15 space-y-1">
                          <div className="text-[9px] font-bold uppercase tracking-wide text-sky-100/85">
                            Aspects on {item.natalSignName}
                          </div>
                          {incomingAspects.length === 0 ? (
                            <div className="text-[9px] text-sky-100/65">
                              No incoming aspects on this sign.
                            </div>
                          ) : (
                            <div className="flex flex-wrap gap-1">
                              {incomingAspects.slice(0, 8).map((asp, aIdx) => (
                                <span
                                  key={`asp-${aIdx}`}
                                  className={`text-[9px] font-mono px-1.5 py-0.5 rounded border ${
                                    asp.isKeySlow
                                      ? asp.layer === 'T'
                                        ? 'bg-[#ffd56b]/22 border-[#ffd56b]/55 text-[#fff2c2] font-bold'
                                        : 'bg-purple-400/20 border-purple-300/45 text-purple-100 font-semibold'
                                      : 'bg-white/[0.08] border-white/15 text-sky-100/85'
                                  }`}
                                >
                                  {asp.label}
                                </span>
                              ))}
                              {incomingAspects.length > 8 && (
                                <span className="text-[9px] font-mono text-sky-100/65 px-1 py-0.5">
                                  +{incomingAspects.length - 8}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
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
  const [showMoonPanel, setShowMoonPanel] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1280 : true
  );
  const [showShiftsPanel, setShowShiftsPanel] = useState<boolean>(false);

  // Speaker readout bubble + Web Speech audio state
  const [speakerBubble, setSpeakerBubble] = useState<OverlaySpeakerBubbleState | null>(null);
  const [activeSpeakerId, setActiveSpeakerId] = useState<string | null>(null);
  const speakerAbortRef = useRef<AbortController | null>(null);
  const speakerFadeTimerRef = useRef<number | null>(null);
  const speakerClearTimerRef = useRef<number | null>(null);
  const speakerFallbackTimerRef = useRef<number | null>(null);

  const clearSpeakerTimers = () => {
    if (speakerFadeTimerRef.current !== null) {
      window.clearTimeout(speakerFadeTimerRef.current);
      speakerFadeTimerRef.current = null;
    }
    if (speakerClearTimerRef.current !== null) {
      window.clearTimeout(speakerClearTimerRef.current);
      speakerClearTimerRef.current = null;
    }
    if (speakerFallbackTimerRef.current !== null) {
      window.clearTimeout(speakerFallbackTimerRef.current);
      speakerFallbackTimerRef.current = null;
    }
  };

  const stopSpeakerAndClose = () => {
    clearSpeakerTimers();
    if (speakerAbortRef.current) {
      speakerAbortRef.current.abort();
      speakerAbortRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setActiveSpeakerId(null);
    setSpeakerBubble(null);
  };

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setSelectedHouseSign(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      clearSpeakerTimers();
      if (speakerAbortRef.current) speakerAbortRef.current.abort();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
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

  const scheduleBubbleAutoFade = (delayMs: number) => {
    clearSpeakerTimers();
    speakerFadeTimerRef.current = window.setTimeout(() => {
      setSpeakerBubble(prev => (prev ? { ...prev, fadingOut: true } : null));
      speakerClearTimerRef.current = window.setTimeout(() => {
        setSpeakerBubble(null);
        setActiveSpeakerId(null);
      }, 550);
    }, delayMs);
  };

  const handleSpeakOverlay = async (
    item: MonthlyOverlayCardItem,
    starMoonOn: boolean,
    trioOn: boolean
  ) => {
    // Toggle off if tapping the same card while speaking
    if (activeSpeakerId === item.id && speakerBubble && (speakerBubble.status === 'speaking' || speakerBubble.status === 'loading')) {
      stopSpeakerAndClose();
      return;
    }

    stopSpeakerAndClose();
    const provider = getOverlayPredictionProvider();
    const controller = new AbortController();
    speakerAbortRef.current = controller;

    const refUtcMs = pickReferenceUtcMsForOverlay(item, selectedYear, selectedMonth, starMoonOn, trioOn);
    const incomingAspects = computeIncomingAspectsOnSign({
      targetSignIndex: item.natalSignIndex,
      refUtcMs,
      placements: natalD1Placements,
      natalLagnaIdx,
      natalRashiIdx,
      excludeTransitGraha: item.graha,
      excludeNatalLord: item.lord
    });
    const aspectSummary =
      incomingAspects.length > 0
        ? incomingAspects.slice(0, 6).map(a => a.label).join(', ')
        : 'None on this sign';

    const title = `${item.graha} over ${item.role} · ${item.lord}`;
    const initialMode = trioOn
      ? item.trioHits.length > 0
        ? 'Trio Same-Star Combo'
        : 'No Trio · Star Check'
      : starMoonOn
      ? item.moonAssociations.length > 0
        ? 'Star + Moon Link'
        : item.starHits.length > 0
        ? 'Star Trigger · No Moon'
        : 'Sign Only · No Star Hit'
      : 'Sign Overlay';

    setActiveSpeakerId(item.id);
    setSpeakerBubble({
      status: 'loading',
      title,
      modeLabel: initialMode,
      provider,
      text: '',
      aspectSummary
    });

    const result = await runOverlaySpeakerVerdict({
      item,
      monthName: MONTH_NAMES[selectedMonth],
      year: selectedYear,
      starMoonOn,
      trioOn,
      incomingAspects,
      providerId: provider,
      abortSignal: controller.signal
    });

    if (controller.signal.aborted) return;

    if (!result.success) {
      setSpeakerBubble({
        status: 'error',
        title,
        modeLabel: result.modeLabel,
        provider: result.providerUsed,
        text: result.error || 'Could not generate overlay readout.',
        aspectSummary
      });
      scheduleBubbleAutoFade(4200);
      return;
    }

    const words = result.text.split(/\s+/).filter(Boolean).length;
    const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window;

    setSpeakerBubble({
      status: canSpeak ? 'speaking' : 'done',
      title,
      modeLabel: result.modeLabel,
      provider: result.providerUsed,
      text: result.text,
      aspectSummary
    });

    if (canSpeak) {
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(result.text);
        utter.lang = 'en-US';
        utter.rate = 1.0;
        utter.pitch = 1.0;
        utter.onend = () => {
          if (controller.signal.aborted) return;
          setSpeakerBubble(prev => (prev ? { ...prev, status: 'done' } : null));
          scheduleBubbleAutoFade(2200);
        };
        utter.onerror = () => {
          if (controller.signal.aborted) return;
          setSpeakerBubble(prev => (prev ? { ...prev, status: 'done' } : null));
          scheduleBubbleAutoFade(2200);
        };
        window.speechSynthesis.speak(utter);

        // Fallback auto-fade in case browser audio is blocked or muted
        speakerFallbackTimerRef.current = window.setTimeout(() => {
          if (controller.signal.aborted) return;
          setSpeakerBubble(prev => (prev ? { ...prev, status: 'done' } : null));
          scheduleBubbleAutoFade(2200);
        }, Math.max(9500, words * 520));
      } catch {
        setSpeakerBubble(prev => (prev ? { ...prev, status: 'done' } : null));
        scheduleBubbleAutoFade(Math.max(7000, words * 380));
      }
    } else {
      scheduleBubbleAutoFade(Math.max(7000, words * 380));
    }
  };

  const getAspectInfo = (signIndex: number) => {
    if (!activeRaycast) return null;
    return activeRaycast.aspectTargets.find(t => t.targetSignIndex === signIndex) || null;
  };

  const pdLordClean = cleanNatalPlanetName(activeDashaHierarchy.pratyantardasha) || activeDashaHierarchy.pratyantardasha;

  const mdStamp = useMemo(() => formatDashaRoleStamp(overlayBundle.mdSpans), [overlayBundle.mdSpans]);
  const adStamp = useMemo(() => formatDashaRoleStamp(overlayBundle.adSpans), [overlayBundle.adSpans]);
  const pdStamp = useMemo(() => formatDashaRoleStamp(overlayBundle.pdSpans), [overlayBundle.pdSpans]);
  const dashaStampTooltip = useMemo(
    () =>
      [
        formatDashaRoleTooltip('MD', overlayBundle.mdSpans, MONTH_NAMES[selectedMonth]),
        formatDashaRoleTooltip('AD', overlayBundle.adSpans, MONTH_NAMES[selectedMonth]),
        formatDashaRoleTooltip('PD', overlayBundle.pdSpans, MONTH_NAMES[selectedMonth])
      ].join(' | '),
    [overlayBundle.mdSpans, overlayBundle.adSpans, overlayBundle.pdSpans, selectedMonth]
  );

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
                    title={dashaStampTooltip}
                    className={`inline-flex flex-wrap items-center gap-x-1 gap-y-0.5 text-[10.5px] font-mono font-bold tracking-wide px-2.5 py-0.5 rounded-lg border tabular-nums ${
                      isCurrentMonth
                        ? 'bg-emerald-400/18 text-emerald-100 border-emerald-300/45'
                        : isPastMonth
                        ? 'bg-white/[0.10] text-sky-100/90 border-white/[0.18]'
                        : 'bg-[#8ad4ff]/18 text-[#bce7ff] border-[#8ad4ff]/45'
                    }`}
                  >
                    <span className="text-[#ffe082]">{mdStamp}</span>
                    <span className="opacity-50">-</span>
                    <span className="text-[#9ce0ff]">{adStamp}</span>
                    <span className="opacity-50">-</span>
                    <span className="text-emerald-200">{pdStamp}</span>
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

              <button
                type="button"
                onClick={() => setShowShiftsPanel(prev => !prev)}
                className={`h-8 px-2.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer transition ${
                  showShiftsPanel
                    ? 'bg-[#ffe082] text-slate-950 border-[#ffe082] shadow-sm'
                    : 'bg-white/[0.10] hover:bg-white/[0.18] border-white/[0.18] text-sky-100'
                }`}
                title={showShiftsPanel ? 'Hide Monthly Shifts panel' : 'Show Monthly Shifts panel'}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Shifts</span>
              </button>

              <button
                type="button"
                onClick={() => setShowMoonPanel(prev => !prev)}
                className={`h-8 px-2.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer transition ${
                  showMoonPanel
                    ? 'bg-white text-slate-950 border-white shadow-sm'
                    : 'bg-white/[0.10] hover:bg-white/[0.18] border-white/[0.18] text-sky-100'
                }`}
                title={showMoonPanel ? 'Hide Moon Transits panel' : 'Show Moon Transits panel'}
              >
                <span className="text-xs leading-none">☽</span>
                <span>Moon</span>
              </button>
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
        {/* MAIN AREA: CENTERED D1 DUAL-LAYER CHART                           */}
        {/* ================================================================= */}
        <div className="flex justify-center">
          {/* CENTERED D1 TRANSIT CHART */}
          <div className="w-full max-w-[900px] mx-auto min-w-0">
            <div className="v2-main-chart-stage rounded-2xl p-2 sm:p-3">
              <div className="grid grid-cols-4 grid-rows-4 gap-1.5 sm:gap-2">
                {[0, 1, 2, 3].map(rowIdx =>
                  [0, 1, 2, 3].map(colIdx => {
                    // Center 2x2: Live Graha Spotlight
                    if ((rowIdx === 1 || rowIdx === 2) && (colIdx === 1 || colIdx === 2)) {
                      if (rowIdx === 1 && colIdx === 1) {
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
        </div>

        {/* ================================================================= */}
        {/* 3 SEPARATE MOVING OVERLAY CARD SECTIONS: MD, AD, PD               */}
        {/* ================================================================= */}
        <div className="space-y-3 pt-1">
          <OverlayMovingStrip
            role="MD"
            year={selectedYear}
            monthIndex={selectedMonth}
            daysInMonth={daysInMonth}
            spans={overlayBundle.mdSpans}
            items={overlayBundle.mdOverlays}
            natalD1Placements={natalD1Placements}
            natalLagnaIdx={natalLagnaIdx}
            natalRashiIdx={natalRashiIdx}
            activeSpeakerId={activeSpeakerId}
            activeSpeakerStatus={speakerBubble?.status || null}
            onSelectOverlay={handleSelectOverlayCard}
            onSpeakOverlay={handleSpeakOverlay}
          />
          <OverlayMovingStrip
            role="AD"
            year={selectedYear}
            monthIndex={selectedMonth}
            daysInMonth={daysInMonth}
            spans={overlayBundle.adSpans}
            items={overlayBundle.adOverlays}
            natalD1Placements={natalD1Placements}
            natalLagnaIdx={natalLagnaIdx}
            natalRashiIdx={natalRashiIdx}
            activeSpeakerId={activeSpeakerId}
            activeSpeakerStatus={speakerBubble?.status || null}
            onSelectOverlay={handleSelectOverlayCard}
            onSpeakOverlay={handleSpeakOverlay}
          />
          <OverlayMovingStrip
            role="PD"
            year={selectedYear}
            monthIndex={selectedMonth}
            daysInMonth={daysInMonth}
            spans={overlayBundle.pdSpans}
            items={overlayBundle.pdOverlays}
            natalD1Placements={natalD1Placements}
            natalLagnaIdx={natalLagnaIdx}
            natalRashiIdx={natalRashiIdx}
            activeSpeakerId={activeSpeakerId}
            activeSpeakerStatus={speakerBubble?.status || null}
            onSelectOverlay={handleSelectOverlayCard}
            onSpeakOverlay={handleSpeakOverlay}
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

      {/* FULL-HEIGHT LEFT-SIDE HIDE/SHOW MONTHLY SHIFTS PANEL */}
      <V2MonthlyShiftsPanel
        year={selectedYear}
        month={selectedMonth}
        selectedDay={selectedDay}
        natalLagnaIdx={natalLagnaIdx}
        natalRashiIdx={natalRashiIdx}
        shifts={monthlyKeyIngresses}
        grahaSymbol={GRAHA_SYMBOL}
        grahaAccentText={GRAHA_ACCENT_TEXT}
        isOpen={showShiftsPanel}
        onToggleOpen={setShowShiftsPanel}
        onSelectDay={setSelectedDay}
      />

      {/* FULL-HEIGHT RIGHT-SIDE HIDE/SHOW MOON TRANSITS PANEL */}
      <V2MoonTransitTickerPanel
        year={selectedYear}
        month={selectedMonth}
        daysInMonth={daysInMonth}
        selectedDay={selectedDay}
        natalLagnaIdx={natalLagnaIdx}
        natalRashiIdx={natalRashiIdx}
        isOpen={showMoonPanel}
        onToggleOpen={setShowMoonPanel}
        onSelectDay={setSelectedDay}
      />

      {/* AUTO-FADING FLOATING SPEAKER VERDICT BUBBLE */}
      <V2OverlaySpeakerBubble
        state={speakerBubble}
        onStopAndClose={stopSpeakerAndClose}
      />
    </div>
  );
};
