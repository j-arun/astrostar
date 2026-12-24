import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  Copy,
  Layers,
  Orbit,
  RotateCcw
} from 'lucide-react';
import type { DashaIntervalItem } from '../data/apiService';
import type { NatalPersonProfileInput, NatalPlacementRow } from '../services/natalDashaPromiseEngine';
import { cleanNatalPlanetName } from '../services/natalDashaPromiseEngine';
import {
  buildDashaHierarchyForTransit,
  computePdTransitHouseReport,
  findActivePdFlatIndex,
  formatShortDate,
  formatShortDateNoYear,
  ordinalHouse,
  resolveNatalReferenceSigns,
  type OverDashaLordMatch
} from '../services/pdTransitHouseReport';

export interface PdOverlayInitialSelection {
  mdLord?: string;
  adLord?: string;
  pdStartDate?: string;
}

export interface PdOverlayPageProps {
  personId: string;
  profile?: NatalPersonProfileInput;
  symbolicLabel?: string;
  placements?: NatalPlacementRow[];
  initialSelection?: PdOverlayInitialSelection | null;
  onClearInitialSelection?: () => void;
  onOpenAskTransit?: (selection: PdOverlayInitialSelection) => void;
}

interface ActiveOverlayRow {
  key: string;
  role: OverDashaLordMatch['role'];
  natalLord: string;
  transitingGraha: string;
  signName: string;
  houseFromMoon: number;
  houseFromMoonName: string;
  houseFromLagna: number;
  houseFromLagnaName: string;
  startDate: string;
  endDate: string;
  days: number;
  isFullPeriod: boolean;
  hasRetrograde: boolean;
  isFullRetrograde: boolean;
}

const ROLE_ORDER: Record<OverDashaLordMatch['role'], number> = {
  MD: 0,
  AD: 1,
  PD: 2
};

function roleBadgeClasses(role: OverDashaLordMatch['role']): string {
  if (role === 'MD') {
    return 'bg-amber-500/15 text-amber-900 dark:text-amber-200 border-amber-500/35';
  }
  if (role === 'AD') {
    return 'bg-sky-500/15 text-sky-900 dark:text-sky-200 border-sky-500/35';
  }
  return 'bg-emerald-500/15 text-emerald-900 dark:text-emerald-200 border-emerald-500/35';
}

export const PdOverlayPage: React.FC<PdOverlayPageProps> = ({
  personId,
  profile,
  symbolicLabel,
  placements,
  initialSelection,
  onClearInitialSelection,
  onOpenAskTransit
}) => {
  const [apiIntervals, setApiIntervals] = useState<DashaIntervalItem[] | null>(null);
  const [apiProfile, setApiProfile] = useState<NatalPersonProfileInput | null>(null);
  const [apiPlacements, setApiPlacements] = useState<NatalPlacementRow[] | null>(null);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);

  const [selectedFlatIndex, setSelectedFlatIndex] = useState<number>(0);
  const [copied, setCopied] = useState<boolean>(false);

  const initializedPersonRef = useRef<string>('');
  const appliedHandoffKeyRef = useRef<string>('');

  useEffect(() => {
    let cancelled = false;
    setIsSyncing(true);
    setApiIntervals(null);
    setApiProfile(null);
    setApiPlacements(null);

    const hasDob = Boolean(profile?.date_of_birth && /^\d{4}-\d{2}-\d{2}$/.test(profile.date_of_birth));
    const dobYear = hasDob ? parseInt(profile!.date_of_birth!.slice(0, 4), 10) || 1976 : 1900;
    const startIso = hasDob ? profile!.date_of_birth! : '1900-01-01';
    const endIso = hasDob ? `${dobYear + 112}-12-31` : '2150-12-31';

    fetch('/api/horoscope/query', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        person_id: personId,
        start_date: startIso,
        end_date: endIso,
        format: 'full'
      })
    })
      .then(r => (r.ok ? r.json() : null))
      .then(json => {
        if (cancelled || !json) return;
        if (json.person_profile) setApiProfile(json.person_profile);
        const d1 = json?.natal_placements?.D1_rashi_chart?.bodies || [];
        const d9 = json?.natal_placements?.D9_navamsha_chart?.bodies || [];
        if (d1.length > 0 || d9.length > 0) {
          setApiPlacements([
            ...d1.map((b: NatalPlacementRow) => ({ ...b, chart_type: 'D1' })),
            ...d9.map((b: NatalPlacementRow) => ({ ...b, chart_type: 'D9' }))
          ]);
        }
        if (Array.isArray(json?.vimshottari_dasha_intervals?.intervals) && json.vimshottari_dasha_intervals.intervals.length > 0) {
          setApiIntervals(json.vimshottari_dasha_intervals.intervals);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setIsSyncing(false);
      });

    return () => {
      cancelled = true;
    };
  }, [personId, profile?.date_of_birth]);

  const effectiveProfile = apiProfile || profile;
  const effectivePlacements = apiPlacements || placements;

  const { mdGroups, flatPds } = useMemo(
    () => buildDashaHierarchyForTransit(effectiveProfile, apiIntervals || undefined),
    [effectiveProfile, apiIntervals]
  );

  useEffect(() => {
    if (flatPds.length === 0) return;

    const hasIncoming = Boolean(
      initialSelection?.pdStartDate || initialSelection?.mdLord || initialSelection?.adLord
    );

    if (hasIncoming) {
      const handoffKey = `${personId}|${initialSelection?.mdLord || ''}|${initialSelection?.adLord || ''}|${initialSelection?.pdStartDate || ''}`;
      if (appliedHandoffKeyRef.current !== handoffKey || !isSyncing) {
        if (initialSelection?.pdStartDate) {
          const targetStart = initialSelection.pdStartDate.slice(0, 10);
          const match = flatPds.findIndex(p => p.startDate === targetStart);
          if (match >= 0) {
            setSelectedFlatIndex(match);
            initializedPersonRef.current = personId;
            appliedHandoffKeyRef.current = handoffKey;
            if (!isSyncing) onClearInitialSelection?.();
            return;
          }
        }
        if (initialSelection?.mdLord) {
          const mdClean = cleanNatalPlanetName(initialSelection.mdLord);
          const adClean = initialSelection.adLord ? cleanNatalPlanetName(initialSelection.adLord) : '';
          const todayIso = new Date().toISOString().slice(0, 10);
          const adCandidates = flatPds.filter(
            p => p.mdLord === mdClean && (!adClean || p.adLord === adClean)
          );
          if (adCandidates.length > 0) {
            const activeInAd = adCandidates.find(p => p.startDate <= todayIso && todayIso <= p.endDate);
            setSelectedFlatIndex((activeInAd || adCandidates[0]).flatIndex);
            initializedPersonRef.current = personId;
            appliedHandoffKeyRef.current = handoffKey;
            if (!isSyncing) onClearInitialSelection?.();
            return;
          }
        }
      }
      return;
    }

    if (initializedPersonRef.current !== personId) {
      setSelectedFlatIndex(findActivePdFlatIndex(flatPds));
      initializedPersonRef.current = personId;
    }
  }, [personId, flatPds, isSyncing, initialSelection?.mdLord, initialSelection?.adLord, initialSelection?.pdStartDate]);

  const safeFlatIndex = Math.min(Math.max(0, selectedFlatIndex), Math.max(0, flatPds.length - 1));
  const selectedPd = flatPds[safeFlatIndex];

  const activeMdGroup = useMemo(() => {
    if (!selectedPd) return mdGroups[0];
    return mdGroups[selectedPd.mdIndex] || mdGroups[0];
  }, [mdGroups, selectedPd]);

  const activeAdGroup = useMemo(() => {
    if (!activeMdGroup || !selectedPd) return activeMdGroup?.ads[0];
    return activeMdGroup.ads[selectedPd.adIndex] || activeMdGroup.ads[0];
  }, [activeMdGroup, selectedPd]);

  const natalRefs = useMemo(
    () => resolveNatalReferenceSigns(effectiveProfile, effectivePlacements),
    [effectiveProfile, effectivePlacements]
  );

  const report = useMemo(() => {
    if (!selectedPd) return null;
    return computePdTransitHouseReport({
      pd: selectedPd,
      lagnaSignIndex: natalRefs.lagnaSignIndex,
      lagnaSignName: natalRefs.lagnaSignName,
      moonSignIndex: natalRefs.moonSignIndex,
      moonSignName: natalRefs.moonSignName,
      planetSignIndices: natalRefs.planetSignIndices
    });
  }, [selectedPd, natalRefs]);

  const overlays = useMemo<ActiveOverlayRow[]>(() => {
    if (!report) return [];
    const list: ActiveOverlayRow[] = [];
    for (const entry of report.entries) {
      for (const stay of entry.stays) {
        for (const match of stay.overDashaLords) {
          list.push({
            key: `${entry.graha}-${match.role}-${stay.startDate}-${stay.signIndex}`,
            role: match.role,
            natalLord: match.lord,
            transitingGraha: entry.graha,
            signName: stay.signName,
            houseFromMoon: stay.houseFromMoon,
            houseFromMoonName: stay.houseFromMoonName,
            houseFromLagna: stay.houseFromLagna,
            houseFromLagnaName: stay.houseFromLagnaName,
            startDate: stay.startDate,
            endDate: stay.endDate,
            days: stay.days,
            isFullPeriod: stay.isFullPeriod,
            hasRetrograde: stay.hasRetrograde,
            isFullRetrograde: stay.isFullRetrograde
          });
        }
      }
    }
    list.sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || b.days - a.days || a.startDate.localeCompare(b.startDate));
    return list;
  }, [report]);

  const counts = useMemo(() => {
    return {
      MD: overlays.filter(o => o.role === 'MD').length,
      AD: overlays.filter(o => o.role === 'AD').length,
      PD: overlays.filter(o => o.role === 'PD').length
    };
  }, [overlays]);

  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const isCurrentPd = Boolean(selectedPd && selectedPd.startDate <= todayIso && todayIso <= selectedPd.endDate);
  const sameYear = Boolean(selectedPd && selectedPd.startDate.slice(0, 4) === selectedPd.endDate.slice(0, 4));
  const formatStaySpan = (s: string, e: string) =>
    sameYear
      ? `${formatShortDateNoYear(s)} – ${formatShortDateNoYear(e)}`
      : `${formatShortDate(s)} – ${formatShortDate(e)}`;

  const handleSelectMd = (mdIndex: number) => {
    const firstPd = mdGroups[mdIndex]?.ads[0]?.pds[0];
    if (firstPd) setSelectedFlatIndex(firstPd.flatIndex);
  };

  const handleSelectAd = (adIndex: number) => {
    const firstPd = activeMdGroup?.ads[adIndex]?.pds[0];
    if (firstPd) setSelectedFlatIndex(firstPd.flatIndex);
  };

  const handleSelectPd = (pdIndex: number) => {
    const nextPd = activeAdGroup?.pds[pdIndex];
    if (nextPd) setSelectedFlatIndex(nextPd.flatIndex);
  };

  const handleCopy = () => {
    if (!report) return;
    const lines = [
      `PD Overlay Summary — ${report.pd.mdLord} MD · ${report.pd.adLord} AD · ${report.pd.pdLord} PD`,
      `Dates: ${formatShortDate(report.pd.startDate)} – ${formatShortDate(report.pd.endDate)} (${report.pd.totalDays} days)`,
      `Natal Anchors: MD ${report.pd.mdLord} (${report.mdLordNatalSignName || '—'}) · AD ${report.pd.adLord} (${report.adLordNatalSignName || '—'}) · PD ${report.pd.pdLord} (${report.pdLordNatalSignName || '—'})`,
      '',
      ...(overlays.length === 0
        ? ['No MD, AD, or PD Lord overlays occur during this PD.']
        : overlays.map(
            o =>
              `- ${o.role} overlay: ${o.days === 1 ? '1 day' : `${o.days} days`} | ${o.transitingGraha} over ${o.natalLord} in ${o.signName} (Moon H${o.houseFromMoon} ${o.houseFromMoonName} / Lagna H${o.houseFromLagna} ${o.houseFromLagnaName}; ${o.isFullPeriod ? 'full PD' : formatStaySpan(o.startDate, o.endDate)})${o.hasRetrograde ? (o.isFullRetrograde ? ' [Retro]' : ' [Part-Retro]') : ''}`
          ))
    ];
    navigator.clipboard?.writeText(lines.join('\n'));
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="max-w-[820px] mx-auto space-y-4">
      <section className="glass-panel rounded-2xl overflow-hidden">
        {/* Compact Window Header */}
        <div className="glass-header-slab px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="glass-control w-9 h-9 rounded-xl flex items-center justify-center text-amber-700 dark:text-amber-300 shrink-0">
              <Layers className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">
                Overlay
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  {symbolicLabel ? `${personId} — ${symbolicLabel}` : personId}
                </span>
                <span aria-hidden="true">·</span>
                <span>Lagna {natalRefs.lagnaSignName}</span>
                <span aria-hidden="true">·</span>
                <span>Moon {natalRefs.moonSignName}</span>
                {isSyncing && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-amber-700 dark:text-amber-300">Syncing...</span>
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onOpenAskTransit && selectedPd && (
              <button
                type="button"
                onClick={() =>
                  onOpenAskTransit({
                    mdLord: selectedPd.mdLord,
                    adLord: selectedPd.adLord,
                    pdStartDate: selectedPd.startDate
                  })
                }
                className="glass-control px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Orbit className="w-3.5 h-3.5" />
                <span>Ask About Transit</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleCopy}
              disabled={!report}
              className="glass-nav-active px-3.5 py-1.5 rounded-xl text-xs font-semibold text-white dark:text-amber-100 flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
        </div>

        {/* Period Picker Row */}
        <div className="px-5 py-4 border-b border-slate-300/60 dark:border-white/10 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Mahadasha (MD)
              </span>
              <select
                value={activeMdGroup?.mdIndex ?? 0}
                onChange={e => handleSelectMd(Number(e.target.value))}
                className="glass-control w-full rounded-xl px-2.5 py-2 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 cursor-pointer"
              >
                {mdGroups.map(md => (
                  <option key={`${md.mdIndex}-${md.mdLord}`} value={md.mdIndex} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                    {md.mdLord} ({md.startDate.slice(0, 4)}–{md.endDate.slice(0, 4)})
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Antardasha (AD)
              </span>
              <select
                value={activeAdGroup?.adIndex ?? 0}
                onChange={e => handleSelectAd(Number(e.target.value))}
                className="glass-control w-full rounded-xl px-2.5 py-2 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 cursor-pointer"
              >
                {(activeMdGroup?.ads || []).map(ad => (
                  <option key={`${ad.adIndex}-${ad.adLord}`} value={ad.adIndex} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                    {ad.adLord} ({ad.startDate.slice(0, 4)}–{ad.endDate.slice(0, 4)})
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                Pratyantardasha (PD)
              </span>
              <select
                value={selectedPd?.pdIndex ?? 0}
                onChange={e => handleSelectPd(Number(e.target.value))}
                className="glass-control w-full rounded-xl px-2.5 py-2 text-xs font-bold text-slate-900 dark:text-amber-200 border-amber-500/45 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 cursor-pointer"
              >
                {(activeAdGroup?.pds || []).map(pd => (
                  <option key={`${pd.pdIndex}-${pd.startDate}`} value={pd.pdIndex} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                    {pd.pdLord} ({formatShortDateNoYear(pd.startDate)} – {formatShortDate(pd.endDate)} · {pd.totalDays}d)
                  </option>
                ))}
              </select>
            </label>
          </div>

          {report && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-700 dark:text-slate-200 tabular-nums">
                <Calendar className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
                <span className="font-semibold">
                  {formatShortDate(report.pd.startDate)} – {formatShortDate(report.pd.endDate)}
                </span>
                <span aria-hidden="true">·</span>
                <span>{report.pd.totalDays} days</span>
                {isCurrentPd && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-emerald-700 dark:text-emerald-300">Current PD</span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setSelectedFlatIndex(Math.max(0, safeFlatIndex - 1))}
                  disabled={safeFlatIndex <= 0}
                  className="glass-control px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1 cursor-pointer disabled:opacity-40 whitespace-nowrap"
                >
                  <ArrowLeft className="w-3 h-3" />
                  <span>Prev</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedFlatIndex(findActivePdFlatIndex(flatPds, todayIso))}
                  className="glass-control px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Today</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedFlatIndex(Math.min(flatPds.length - 1, safeFlatIndex + 1))}
                  disabled={safeFlatIndex >= flatPds.length - 1}
                  className="glass-control px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1 cursor-pointer disabled:opacity-40 whitespace-nowrap"
                >
                  <span>Next</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Natal Anchor Lords & Overlay Counts */}
        {report && (
          <div className="px-5 py-3 border-b border-slate-300/60 dark:border-white/10 bg-slate-200/25 dark:bg-white/[0.02] flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-600 dark:text-slate-300">
              <span>
                <strong className="text-amber-800 dark:text-amber-300">MD:</strong> {report.pd.mdLord} in {report.mdLordNatalSignName || '—'}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <strong className="text-sky-800 dark:text-sky-300">AD:</strong> {report.pd.adLord} in {report.adLordNatalSignName || '—'}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <strong className="text-emerald-800 dark:text-emerald-300">PD:</strong> {report.pd.pdLord} in {report.pdLordNatalSignName || '—'}
              </span>
            </div>
            <div className="text-[11px] text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
              {counts.MD} MD · {counts.AD} AD · {counts.PD} PD
            </div>
          </div>
        )}

        {/* Active Overlays List */}
        {report && overlays.length === 0 ? (
          <div className="px-5 py-10 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              No MD, AD, or PD Lord overlays occur during this PD.
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              None of the 8 tracked grahas transit the natal signs of {report.pd.mdLord}, {report.pd.adLord}, or {report.pd.pdLord}.
            </p>
            {onOpenAskTransit && selectedPd && (
              <button
                type="button"
                onClick={() =>
                  onOpenAskTransit({
                    mdLord: selectedPd.mdLord,
                    adLord: selectedPd.adLord,
                    pdStartDate: selectedPd.startDate
                  })
                }
                className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300 hover:underline cursor-pointer"
              >
                <Orbit className="w-3.5 h-3.5" />
                <span>Open full 8-graha transit table</span>
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-300/45 dark:divide-white/10">
            {overlays.map(ov => (
              <div
                key={ov.key}
                className="px-5 py-3.5 bg-slate-200/50 dark:bg-slate-500/15 hover:bg-slate-200/75 dark:hover:bg-slate-500/25 transition-colors flex flex-wrap items-center justify-between gap-3"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-white flex flex-wrap items-center gap-x-2">
                    <span>{ov.transitingGraha} over {ov.natalLord}</span>
                    <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                      ({ov.signName})
                    </span>
                    {ov.hasRetrograde && (
                      <span className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
                        {ov.isFullRetrograde ? 'Retrograde' : 'Includes retrograde'}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                    Moon H{ov.houseFromMoon} ({ordinalHouse(ov.houseFromMoon)} · {ov.houseFromMoonName})
                    <span aria-hidden="true"> · </span>
                    Lagna H{ov.houseFromLagna} ({ordinalHouse(ov.houseFromLagna)} · {ov.houseFromLagnaName})
                  </div>
                </div>

                <div className="flex flex-col items-end gap-1 shrink-0 tabular-nums">
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold whitespace-nowrap ${roleBadgeClasses(ov.role)}`}
                  >
                    <span>{ov.role} overlay:</span>
                    <span>{ov.days === 1 ? '1 day' : `${ov.days} days`}</span>
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {ov.isFullPeriod ? 'Full PD' : formatStaySpan(ov.startDate, ov.endDate)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
