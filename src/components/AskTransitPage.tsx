import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  Copy,
  Orbit,
  RotateCcw,
  Search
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
  resolveNatalReferenceSigns
} from '../services/pdTransitHouseReport';

export interface AskTransitInitialSelection {
  mdLord?: string;
  adLord?: string;
  pdStartDate?: string;
}

export interface AskTransitPageProps {
  personId: string;
  profile?: NatalPersonProfileInput;
  symbolicLabel?: string;
  placements?: NatalPlacementRow[];
  initialSelection?: AskTransitInitialSelection | null;
  onClearInitialSelection?: () => void;
  onOpenNatalDasha?: () => void;
}

export const AskTransitPage: React.FC<AskTransitPageProps> = ({
  personId,
  profile,
  symbolicLabel,
  placements,
  initialSelection,
  onClearInitialSelection,
  onOpenNatalDasha
}) => {
  const [apiIntervals, setApiIntervals] = useState<DashaIntervalItem[] | null>(null);
  const [apiProfile, setApiProfile] = useState<NatalPersonProfileInput | null>(null);
  const [apiPlacements, setApiPlacements] = useState<NatalPlacementRow[] | null>(null);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);

  const [selectedFlatIndex, setSelectedFlatIndex] = useState<number>(0);
  const [pdSearchQuery, setPdSearchQuery] = useState<string>('');
  const [copiedSummary, setCopiedSummary] = useState<boolean>(false);

  // Sync authoritative server dasha intervals & natal placements when person changes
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

  // Track initial anchoring per person and consumed handoff key so clearing the handoff never resets the chosen PD
  const initializedPersonRef = React.useRef<string>('');
  const appliedHandoffKeyRef = React.useRef<string>('');

  // Set default PD to today's active period (or incoming selection from Natal Dasha Promise)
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

  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const isCurrentPd = Boolean(selectedPd && selectedPd.startDate <= todayIso && todayIso <= selectedPd.endDate);

  // Filtered direct PD list for one-step jumping
  const filteredDirectPds = useMemo(() => {
    const q = pdSearchQuery.trim().toLowerCase();
    if (!q) {
      // Show a practical window centered around the selected PD so dropdown stays crisp & fast
      const start = Math.max(0, safeFlatIndex - 18);
      const end = Math.min(flatPds.length, safeFlatIndex + 36);
      return flatPds.slice(start, end);
    }
    return flatPds
      .filter(p => {
        const hay = `${p.mdLord} ${p.adLord} ${p.pdLord} ${p.startDate} ${p.endDate}`.toLowerCase();
        return q.split(/\s+/).every(tok => hay.includes(tok));
      })
      .slice(0, 80);
  }, [flatPds, pdSearchQuery, safeFlatIndex]);

  const handleSelectMd = (mdIndex: number) => {
    const nextMd = mdGroups[mdIndex];
    const firstPd = nextMd?.ads[0]?.pds[0];
    if (firstPd) setSelectedFlatIndex(firstPd.flatIndex);
  };

  const handleSelectAd = (adIndex: number) => {
    const nextAd = activeMdGroup?.ads[adIndex];
    const firstPd = nextAd?.pds[0];
    if (firstPd) setSelectedFlatIndex(firstPd.flatIndex);
  };

  const handleSelectPdWithinAd = (pdIndex: number) => {
    const nextPd = activeAdGroup?.pds[pdIndex];
    if (nextPd) setSelectedFlatIndex(nextPd.flatIndex);
  };

  const handleJumpToday = () => {
    setSelectedFlatIndex(findActivePdFlatIndex(flatPds, todayIso));
  };

  const handleCopyReport = () => {
    if (!report) return;
    navigator.clipboard?.writeText(report.plainTextReport);
    setCopiedSummary(true);
    setTimeout(() => setCopiedSummary(false), 1800);
  };

  const sameYear = Boolean(selectedPd && selectedPd.startDate.slice(0, 4) === selectedPd.endDate.slice(0, 4));
  const formatStaySpan = (start: string, end: string) =>
    sameYear
      ? `${formatShortDateNoYear(start)} – ${formatShortDateNoYear(end)}`
      : `${formatShortDate(start)} – ${formatShortDate(end)}`;

  const multiHouseCount = report ? report.entries.filter(e => e.houseCount > 1).length : 0;

  return (
    <div className="space-y-5 max-w-[1200px] mx-auto">
      {/* Main Header & Controls Panel */}
      <section className="glass-panel rounded-2xl overflow-hidden">
        <div className="glass-header-slab px-5 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="glass-control w-10 h-10 rounded-xl flex items-center justify-center text-amber-700 dark:text-amber-300 shrink-0">
              <Orbit className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white tracking-tight text-balance">
                Ask About Transit
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  {symbolicLabel ? `${personId} — ${symbolicLabel}` : personId}
                </span>
                <span aria-hidden="true">·</span>
                <span>Lagna {natalRefs.lagnaSignName}</span>
                <span aria-hidden="true">·</span>
                <span>Moon {natalRefs.moonSignName}</span>
                <span aria-hidden="true">·</span>
                <span>8 grahas (excluding Moon)</span>
                {isSyncing && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-amber-700 dark:text-amber-300">Syncing dasha dates...</span>
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onOpenNatalDasha && (
              <button
                type="button"
                onClick={onOpenNatalDasha}
                className="glass-control px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white transition cursor-pointer whitespace-nowrap shrink-0"
              >
                Natal Dasha Promise
              </button>
            )}
            <button
              type="button"
              onClick={handleCopyReport}
              disabled={!report}
              className="glass-nav-active px-4 py-2 rounded-xl text-xs font-semibold text-white dark:text-amber-100 flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {copiedSummary ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedSummary ? 'Copied' : 'Copy Report'}</span>
            </button>
          </div>
        </div>

        {/* Period Picker Area */}
        <div className="p-5 space-y-4">
          {/* 3-Step MD / AD / PD Selector */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Mahadasha (MD)
              </span>
              <select
                value={activeMdGroup?.mdIndex ?? 0}
                onChange={e => handleSelectMd(Number(e.target.value))}
                className="glass-control w-full rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 cursor-pointer"
              >
                {mdGroups.map(md => (
                  <option key={`${md.mdIndex}-${md.mdLord}`} value={md.mdIndex} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                    {md.mdLord} MD ({md.startDate.slice(0, 4)}–{md.endDate.slice(0, 4)})
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Antardasha (AD)
              </span>
              <select
                value={activeAdGroup?.adIndex ?? 0}
                onChange={e => handleSelectAd(Number(e.target.value))}
                className="glass-control w-full rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 cursor-pointer"
              >
                {(activeMdGroup?.ads || []).map(ad => (
                  <option key={`${ad.adIndex}-${ad.adLord}`} value={ad.adIndex} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                    {ad.adLord} AD ({formatShortDateNoYear(ad.startDate)} {ad.startDate.slice(0, 4)} – {formatShortDateNoYear(ad.endDate)} {ad.endDate.slice(0, 4)})
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                Pratyantardasha (PD · Active Focus)
              </span>
              <select
                value={selectedPd?.pdIndex ?? 0}
                onChange={e => handleSelectPdWithinAd(Number(e.target.value))}
                className="glass-control w-full rounded-xl px-3 py-2.5 text-sm font-bold text-slate-900 dark:text-amber-200 border-amber-500/45 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 cursor-pointer"
              >
                {(activeAdGroup?.pds || []).map(pd => (
                  <option key={`${pd.pdIndex}-${pd.startDate}`} value={pd.pdIndex} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                    {pd.pdLord} PD ({formatShortDateNoYear(pd.startDate)} – {formatShortDate(pd.endDate)} · {pd.totalDays}d)
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Direct PD Jump Row + Sequential Stepping */}
          <div className="pt-3 border-t border-slate-300/60 dark:border-white/10 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px] max-w-[240px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={pdSearchQuery}
                onChange={e => setPdSearchQuery(e.target.value)}
                placeholder="Filter PD (e.g. 2027, Saturn)"
                className="glass-control w-full rounded-xl pl-8 pr-3 py-2 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
              />
            </div>

            <select
              aria-label="Jump directly to any PD"
              value={safeFlatIndex}
              onChange={e => setSelectedFlatIndex(Number(e.target.value))}
              className="glass-control flex-1 min-w-[240px] rounded-xl px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 cursor-pointer tabular-nums"
            >
              {filteredDirectPds.length === 0 ? (
                <option value={safeFlatIndex}>No matching PD periods</option>
              ) : (
                filteredDirectPds.map(p => (
                  <option key={p.flatIndex} value={p.flatIndex} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                    {p.mdLord} &gt; {p.adLord} &gt; {p.pdLord} ({p.startDate} to {p.endDate} · {p.totalDays}d)
                  </option>
                ))
              )}
            </select>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setSelectedFlatIndex(Math.max(0, safeFlatIndex - 1))}
                disabled={safeFlatIndex <= 0}
                className="glass-control px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1 cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
                title="Previous PD"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Prev</span>
              </button>
              <button
                type="button"
                onClick={handleJumpToday}
                className="glass-control px-3 py-2 rounded-xl text-xs font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                title="Jump to active PD for today"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Today</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedFlatIndex(Math.min(flatPds.length - 1, safeFlatIndex + 1))}
                disabled={safeFlatIndex >= flatPds.length - 1}
                className="glass-control px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1 cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
                title="Next PD"
              >
                <span>Next</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Active PD One-View Transit House Report */}
      {report && (
        <section className="glass-panel rounded-2xl overflow-hidden">
          {/* Selected PD Context Strip */}
          <div className="px-5 py-4 border-b border-slate-300/60 dark:border-white/10 flex flex-wrap items-baseline justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white tracking-tight">
                {report.pd.mdLord} MD · {report.pd.adLord} AD · {report.pd.pdLord} PD
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5 tabular-nums">
                <Calendar className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
                <span>
                  {formatShortDate(report.pd.startDate)} – {formatShortDate(report.pd.endDate)}
                </span>
                <span aria-hidden="true">·</span>
                <span>{report.pd.totalDays} days</span>
                {isCurrentPd && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-emerald-700 dark:text-emerald-300">Current period</span>
                  </>
                )}
              </p>
            </div>
            <div className="text-right space-y-0.5">
              <div className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                {8 - multiHouseCount} single-house · {multiHouseCount} multi-house
              </div>
              {(report.mdLordNatalSignName || report.adLordNatalSignName || report.pdLordNatalSignName) && (
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Gray row = over natal{' '}
                  {[
                    report.mdLordNatalSignName ? `MD ${report.pd.mdLord} (${report.mdLordNatalSignName})` : '',
                    report.adLordNatalSignName ? `AD ${report.pd.adLord} (${report.adLordNatalSignName})` : '',
                    report.pdLordNatalSignName ? `PD ${report.pd.pdLord} (${report.pdLordNatalSignName})` : ''
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              )}
            </div>
          </div>

          {/* Crisp 8-Graha House Placement Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-300/60 dark:border-white/10 text-xs font-semibold text-slate-600 dark:text-slate-300 bg-slate-200/35 dark:bg-white/[0.03]">
                  <th className="py-3 pl-5 pr-3 whitespace-nowrap">Graha</th>
                  <th className="py-3 px-3 whitespace-nowrap">Sign</th>
                  <th className="py-3 px-3 whitespace-nowrap">From Moon</th>
                  <th className="py-3 px-3 whitespace-nowrap">From Lagna</th>
                  <th className="py-3 pl-3 pr-5 text-right whitespace-nowrap">Dates in PD</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-300/45 dark:divide-white/10">
                {report.entries.map(entry =>
                  entry.stays.map((stay, stayIdx) => {
                    const isFirst = stayIdx === 0;
                    const isMulti = entry.houseCount > 1;
                    const isOverDashaLord = stay.overDashaLords.length > 0;
                    const overLabel = isOverDashaLord
                      ? `Over ${stay.overDashaLords.map(m => `${m.role} Lord (${m.lord})`).join(' & ')}`
                      : '';
                    return (
                      <tr
                        key={`${entry.graha}-${stay.startDate}-${stay.signIndex}`}
                        className={`transition-colors ${
                          isOverDashaLord
                            ? 'bg-slate-200/80 dark:bg-slate-500/25 hover:bg-slate-300/70 dark:hover:bg-slate-500/35'
                            : 'hover:bg-white/40 dark:hover:bg-white/[0.04]'
                        } ${
                          isFirst ? '' : 'border-t border-dashed border-slate-300/40 dark:border-white/10'
                        }`}
                      >
                        <td className="py-3 pl-5 pr-3 align-top whitespace-nowrap">
                          {isFirst ? (
                            <div>
                              <div className="font-bold text-slate-900 dark:text-white">
                                {entry.graha}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                {entry.houseCount === 1 ? '1 house' : `${entry.houseCount} houses`}
                              </div>
                            </div>
                          ) : (
                            <div className="text-xs text-slate-400 dark:text-slate-500 pl-2">↳ then</div>
                          )}
                        </td>

                        <td className="py-3 px-3 align-top whitespace-nowrap">
                          <div className="font-semibold text-slate-800 dark:text-slate-100">
                            {stay.signName}
                          </div>
                          {isOverDashaLord && (
                            <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                              {overLabel}
                            </div>
                          )}
                          {stay.hasRetrograde && (
                            <div className="text-[11px] text-amber-700 dark:text-amber-300">
                              {stay.isFullRetrograde ? 'Retrograde (Vakra)' : 'Includes retrograde'}
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-3 align-top">
                          <div className="flex items-baseline gap-1.5 whitespace-nowrap">
                            <span className="font-mono font-bold text-sky-800 dark:text-sky-300 tabular-nums">
                              H{stay.houseFromMoon}
                            </span>
                            <span className="text-xs text-slate-500 dark:text-slate-400">
                              ({ordinalHouse(stay.houseFromMoon)})
                            </span>
                          </div>
                          <div className="text-xs text-slate-700 dark:text-slate-200 mt-0.5">
                            {stay.houseFromMoonName} · <span className="text-slate-500 dark:text-slate-400">{stay.houseFromMoonMeaning}</span>
                          </div>
                        </td>

                        <td className="py-3 px-3 align-top">
                          <div className="flex items-baseline gap-1.5 whitespace-nowrap">
                            <span className="font-mono font-bold text-amber-800 dark:text-amber-300 tabular-nums">
                              H{stay.houseFromLagna}
                            </span>
                            <span className="text-xs text-slate-500 dark:text-slate-400">
                              ({ordinalHouse(stay.houseFromLagna)})
                            </span>
                          </div>
                          <div className="text-xs text-slate-700 dark:text-slate-200 mt-0.5">
                            {stay.houseFromLagnaName} · <span className="text-slate-500 dark:text-slate-400">{stay.houseFromLagnaMeaning}</span>
                          </div>
                        </td>

                        <td className="py-3 pl-3 pr-5 align-top text-right whitespace-nowrap tabular-nums">
                          {stay.isFullPeriod ? (
                            <span className="text-xs text-slate-600 dark:text-slate-300">
                              Full PD · {stay.days}d
                            </span>
                          ) : (
                            <div>
                              <div className="text-xs font-medium text-slate-800 dark:text-slate-100">
                                {formatStaySpan(stay.startDate, stay.endDate)}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                {stay.days}d {isMulti && stayIdx === 0 ? '· ingresses' : ''}
                              </div>
                            </div>
                          )}
                          {isOverDashaLord && (
                            <div className="mt-1.5 flex flex-col items-end gap-1">
                              {stay.overDashaLords.map(m => {
                                const badgeTone =
                                  m.role === 'MD'
                                    ? 'bg-amber-500/15 text-amber-900 dark:text-amber-200 border-amber-500/35'
                                    : m.role === 'AD'
                                    ? 'bg-sky-500/15 text-sky-900 dark:text-sky-200 border-sky-500/35'
                                    : 'bg-emerald-500/15 text-emerald-900 dark:text-emerald-200 border-emerald-500/35';
                                return (
                                  <span
                                    key={`${m.role}-${m.lord}`}
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold ${badgeTone}`}
                                    title={`Transiting ${entry.graha} passes over natal ${m.role} Lord ${m.lord} (${stay.signName})`}
                                  >
                                    <span>{m.role} overlay:</span>
                                    <span>{stay.days === 1 ? '1 day' : `${stay.days} days`}</span>
                                  </span>
                                );
                              })}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Short 8-Line Plain Report Summary */}
          <div className="px-5 py-4 border-t border-slate-300/60 dark:border-white/10 bg-slate-200/25 dark:bg-white/[0.02]">
            <div className="flex items-center justify-between gap-2 mb-2">
              <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200">
                Quick Summary
              </h3>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Moon excluded
              </span>
            </div>
            <ul className="space-y-1 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
              {report.entries.map(entry => (
                <li key={entry.graha} className="tabular-nums">
                  <strong className="text-slate-900 dark:text-white font-semibold">{entry.graha}</strong>
                  {' '}
                  <span className="text-slate-500 dark:text-slate-400">
                    ({entry.houseCount === 1 ? '1 house' : `${entry.houseCount} houses`}):
                  </span>{' '}
                  {entry.stays.map((st, idx) => (
                    <React.Fragment key={`${entry.graha}-s-${idx}`}>
                      {idx > 0 && <span className="text-slate-400 dark:text-slate-500"> → </span>}
                      <span className="font-medium text-slate-800 dark:text-slate-100">{st.signName}</span>{' '}
                      <span>
                        (Moon H{st.houseFromMoon} {st.houseFromMoonName} / Lagna H{st.houseFromLagna} {st.houseFromLagnaName}
                        {!st.isFullPeriod ? ` · ${formatStaySpan(st.startDate, st.endDate)}` : ''})
                      </span>
                      {st.hasRetrograde && (
                        <span className="text-amber-700 dark:text-amber-300">
                          {st.isFullRetrograde ? ' Retro' : ' Part-Retro'}
                        </span>
                      )}
                      {st.overDashaLords.length > 0 && (
                        <span className="font-medium text-slate-700 dark:text-slate-200">
                          {' '}·{' '}
                          {st.overDashaLords
                            .map(m => `${m.role} overlay: ${st.days === 1 ? '1 day' : `${st.days} days`}`)
                            .join(', ')}
                        </span>
                      )}
                    </React.Fragment>
                  ))}
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}
    </div>
  );
};
