import React, { useEffect, useState } from 'react';
import {
  Briefcase,
  Check,
  Compass,
  Copy,
  Download,
  Edit3,
  FileText,
  Heart,
  Landmark,
  Lock,
  ShieldCheck,
  Tag,
  Trash2,
  SlidersHorizontal,
  Unlock,
  X
} from 'lucide-react';
import { OFFLINE_CITIES_DB } from '../natal_v1/citiesTzData';
import type {
  AyanamsaMode,
  NatalV1ComputedChart,
  NatalV1PrivateLinkRecord,
  NodeMode,
  ResolvedPlaceLocation
} from '../natal_v1/types';
import { D1VerificationPanel, SouthIndianChartCard } from './NatalV1SouthIndianGrid';
import {
  fetchSymbolicLabels,
  getCachedSymbolicLabels,
  saveSymbolicLabel
} from '../natal_v1/symbolicLabelsClient';
import {
  fetchSectionRunGateSnapshot,
  type GatedSectionKey,
  getReportLockForPerson,
  getRunGateForPerson,
  RUN_GATE_LOCKS_UPDATED_EVENT,
  RUN_GATES_UPDATED_EVENT,
  type SectionReportLockState,
  type SectionRunGateState,
  setAllSectionRunGates,
  updateSectionRunGate
} from '../natal_v1/sectionRunGatesClient';
import { deletePersonProfile } from '../data/apiService';

type OutputTab = 'd1_verify' | 'all_south' | 'dump' | 'shadbala' | 'ashtakavarga' | 'yogas_dasha';

interface GeneratedResponseState {
  profileCode: string;
  referenceLabel?: string;
  dumpFileRelativePath: string;
  dumpText: string;
  chart?: NatalV1ComputedChart;
  resolvedPlace?: ResolvedPlaceLocation;
}

export default function NatalV1Studio() {
  // Core 3 minimum birth inputs
  const [dob, setDob] = useState<string>('1976-01-26');
  const [tob, setTob] = useState<string>('05:45:00');
  const [place, setPlace] = useState<string>('Chennai, Tamil Nadu, India');

  // Optional internal app link label & calculation settings
  const [referenceLabel, setReferenceLabel] = useState<string>('');
  const [ayanamsa, setAyanamsa] = useState<AyanamsaMode>('lahiri');
  const [nodeMode, setNodeMode] = useState<NodeMode>('mean');
  const [redactBirthBoundary, setRedactBirthBoundary] = useState<boolean>(true);
  const [showAdvanced, setShowAdvanced] = useState<boolean>(false);
  const [manualLat, setManualLat] = useState<string>('');
  const [manualLon, setManualLon] = useState<string>('');
  const [manualTzOffset, setManualTzOffset] = useState<string>('');

  // Execution & saved links state
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<GeneratedResponseState | null>(null);
  const [activeTab, setActiveTab] = useState<OutputTab>('d1_verify');
  const [selectedVargaCode, setSelectedVargaCode] = useState<string>('D1');
  const [vargaViewMode, setVargaViewMode] = useState<'all_grid' | 'single'>('all_grid');
  const [savedProfiles, setSavedProfiles] = useState<NatalV1PrivateLinkRecord[]>([]);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [editingLabelCode, setEditingLabelCode] = useState<string | null>(null);
  const [editingLabelDraft, setEditingLabelDraft] = useState<string>('');
  const [isSavingLabel, setIsSavingLabel] = useState<boolean>(false);
  const [confirmDeleteCode, setConfirmDeleteCode] = useState<string | null>(null);
  const [deletingCode, setDeletingCode] = useState<string | null>(null);
  const [registryErrorMsg, setRegistryErrorMsg] = useState<string | null>(null);
  const [symbolicLabels, setSymbolicLabels] = useState<Record<string, string>>(() => getCachedSymbolicLabels());
  const [runGates, setRunGates] = useState<Record<string, SectionRunGateState>>({});
  const [reportLocks, setReportLocks] = useState<Record<string, SectionReportLockState>>({});
  const [updatingGateKey, setUpdatingGateKey] = useState<string | null>(null);
  const [lockingAll, setLockingAll] = useState<boolean>(false);

  const loadSavedProfiles = async () => {
    try {
      const res = await fetch('/api/natal/v1/profiles');
      if (!res.ok) return;
      const data = await res.json();
      if (data?.success && Array.isArray(data.profiles)) {
        setSavedProfiles(data.profiles);
      }
    } catch {}
  };

  const loadRunGates = async () => {
    const snap = await fetchSectionRunGateSnapshot();
    setRunGates(snap.gates);
    setReportLocks(snap.locks);
  };

  useEffect(() => {
    loadSavedProfiles();
    loadRunGates();
    fetchSymbolicLabels().then(labels => setSymbolicLabels(labels));

    const onPersonsUpdated = (e: Event) => {
      const deletedId = (e as CustomEvent<{ deletedPersonId?: string }> | undefined)?.detail?.deletedPersonId;
      if (deletedId) {
        setResult(prev => (prev && prev.profileCode === deletedId ? null : prev));
        setConfirmDeleteCode(prev =>
          prev === deletedId || prev === `header:${deletedId}` ? null : prev
        );
      }
      loadSavedProfiles();
      loadRunGates();
    };
    const onGatesUpdated = (e: Event) => {
      const detail = (e as CustomEvent<Record<string, SectionRunGateState>>)?.detail;
      if (detail && typeof detail === 'object') {
        setRunGates(detail);
      } else {
        loadRunGates();
      }
    };
    const onLocksUpdated = (e: Event) => {
      const detail = (e as CustomEvent<Record<string, SectionReportLockState>>)?.detail;
      if (detail && typeof detail === 'object') {
        setReportLocks(detail);
      } else {
        loadRunGates();
      }
    };
    const onLabelsUpdated = (e: Event) => {
      const detail = (e as CustomEvent<Record<string, string>>)?.detail;
      if (detail && typeof detail === 'object') {
        setSymbolicLabels(detail);
      }
    };

    window.addEventListener('astro-persons-updated', onPersonsUpdated);
    window.addEventListener(RUN_GATES_UPDATED_EVENT, onGatesUpdated);
    window.addEventListener(RUN_GATE_LOCKS_UPDATED_EVENT, onLocksUpdated);
    window.addEventListener('astro-labels-updated', onLabelsUpdated);
    return () => {
      window.removeEventListener('astro-persons-updated', onPersonsUpdated);
      window.removeEventListener(RUN_GATES_UPDATED_EVENT, onGatesUpdated);
      window.removeEventListener(RUN_GATE_LOCKS_UPDATED_EVENT, onLocksUpdated);
      window.removeEventListener('astro-labels-updated', onLabelsUpdated);
    };
  }, []);

  const handleToggleRunGate = async (profileCode: string, section: GatedSectionKey) => {
    const busyKey = `${profileCode}:${section}`;
    const lock = getReportLockForPerson(reportLocks, profileCode);
    if (updatingGateKey === busyKey || lock[section]) return;
    setRegistryErrorMsg(null);
    setUpdatingGateKey(busyKey);
    try {
      const current = getRunGateForPerson(runGates, profileCode);
      const res = await updateSectionRunGate(profileCode, section, !current[section]);
      setRunGates(res.gates);
      setReportLocks(res.locks);
      if (!res.ok && res.error) {
        setRegistryErrorMsg(res.error);
      }
    } finally {
      setUpdatingGateKey(null);
    }
  };

  const hasAnyEnabledGate = Object.entries(runGates).some(([id, g]) => {
    const l = getReportLockForPerson(reportLocks, id);
    return (g.love && !l.love) || (g.career && !l.career) || (g.asset && !l.asset);
  });

  const handleLockAllGates = async () => {
    if (lockingAll) return;
    setLockingAll(true);
    try {
      const ids = Array.from(
        new Set(['001ME', ...savedProfiles.map(p => p.profileCode), ...Object.keys(runGates)])
      );
      let latestGates = runGates;
      let latestLocks = reportLocks;
      for (const id of ids) {
        const g = getRunGateForPerson(latestGates, id);
        if (g.love || g.career || g.asset) {
          const snap = await setAllSectionRunGates(id, false);
          latestGates = snap.gates;
          latestLocks = snap.locks;
        }
      }
      setRunGates(latestGates);
      setReportLocks(latestLocks);
    } finally {
      setLockingAll(false);
    }
  };

  const renderGateControls = (profileCode: string, compact = false) => {
    const gate = getRunGateForPerson(runGates, profileCode);
    const lock = getReportLockForPerson(reportLocks, profileCode);
    const items: {
      key: GatedSectionKey;
      label: string;
      icon: React.ReactNode;
      activeClass: string;
    }[] = [
      {
        key: 'love',
        label: 'Love',
        icon: <Heart className="w-3 h-3 shrink-0" />,
        activeClass: 'bg-rose-600 text-white border-rose-500 shadow-sm'
      },
      {
        key: 'career',
        label: 'Career',
        icon: <Briefcase className="w-3 h-3 shrink-0" />,
        activeClass: 'bg-indigo-600 text-white border-indigo-500 shadow-sm'
      },
      {
        key: 'asset',
        label: 'Asset',
        icon: <Landmark className="w-3 h-3 shrink-0" />,
        activeClass: 'bg-emerald-600 text-white border-emerald-500 shadow-sm'
      }
    ];

    return (
      <div className="flex flex-wrap items-center gap-1.5">
        {items.map(item => {
          const isLockedByReport = lock[item.key] === true;
          const isEnabled = !isLockedByReport && gate[item.key] === true;
          const isBusy = updatingGateKey === `${profileCode}:${item.key}`;
          return (
            <button
              key={item.key}
              type="button"
              disabled={isBusy || isLockedByReport}
              onClick={() => void handleToggleRunGate(profileCode, item.key)}
              title={
                isLockedByReport
                  ? `${item.label} report already saved for ${profileCode}. Delete the saved report first to re-enable generation.`
                  : isEnabled
                  ? `${item.label} generation enabled for 1 run on ${profileCode} (icon visible in Chart Selector). Click to lock now.`
                  : `${item.label} generation disabled on ${profileCode}. Click to enable 1 run and show its Chart Selector icon.`
              }
              aria-pressed={isEnabled}
              className={`inline-flex items-center gap-1 rounded-lg border transition whitespace-nowrap ${
                compact ? 'px-2 py-1 text-[10px] font-semibold' : 'px-2.5 py-1 text-[11px] font-semibold'
              } ${
                isLockedByReport
                  ? 'glass-control border-slate-300/60 dark:border-white/10 text-slate-400 dark:text-slate-500 opacity-65 cursor-not-allowed'
                  : isEnabled
                  ? `${item.activeClass} cursor-pointer disabled:opacity-60`
                  : 'glass-control border-slate-300/70 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:border-amber-500/50 hover:text-slate-900 dark:hover:text-white cursor-pointer disabled:opacity-60'
              }`}
            >
              {isEnabled ? (
                <Unlock className="w-2.5 h-2.5 shrink-0" />
              ) : (
                <Lock className="w-2.5 h-2.5 shrink-0 opacity-75" />
              )}
              {item.icon}
              <span>{item.label}</span>
              <span className={isEnabled ? 'opacity-95 font-bold' : 'opacity-70'}>
                {isLockedByReport ? 'Saved' : isEnabled ? '1 Run' : 'Off'}
              </span>
            </button>
          );
        })}
      </div>
    );
  };

  const handleCopy = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2200);
  };

  const handleDownloadTxt = (filename: string, content: string) => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsGenerating(true);

    try {
      const payload: Record<string, any> = {
        dob,
        tob,
        place,
        ayanamsa,
        nodeMode,
        referenceLabel,
        redactBirthBoundary
      };
      if (manualLat.trim() !== '' && manualLon.trim() !== '') {
        payload.lat = Number(manualLat);
        payload.lon = Number(manualLon);
      }
      if (manualTzOffset.trim() !== '') {
        payload.timezoneOffsetMin = Number(manualTzOffset);
      }

      const res = await fetch('/api/natal/v1/dump', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data?.error || 'Failed to compute Natal v1 artifacts.');
      }

      setResult({
        profileCode: data.profileCode,
        referenceLabel: data.referenceLabel || (referenceLabel.trim() !== data.profileCode ? referenceLabel.trim() : ''),
        dumpFileRelativePath: data.dumpFileRelativePath,
        dumpText: data.dumpText,
        chart: data.chart,
        resolvedPlace: data.resolvedPlace
      });
      setActiveTab('d1_verify');
      setSelectedVargaCode('D1');
      await loadSavedProfiles();
      // === [ADDON: NATAL_V1_START] ===
      window.dispatchEvent(new CustomEvent('astro-persons-updated'));
      // === [ADDON: NATAL_V1_END] ===
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unexpected error during local calculation.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleLoadExistingDump = async (rec: NatalV1PrivateLinkRecord) => {
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/natal/v1/profiles/${encodeURIComponent(rec.profileCode)}/chart`);
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data?.error || 'Could not load saved profile.');
      }
      setResult({
        profileCode: data.profileCode,
        referenceLabel: data.referenceLabel ?? (rec.referenceLabel !== rec.profileCode ? rec.referenceLabel : ''),
        dumpFileRelativePath: data.dumpFileRelativePath || rec.dumpFileRelativePath,
        dumpText: data.dumpText,
        chart: data.chart,
        resolvedPlace: data.resolvedPlace
      });
      setActiveTab('d1_verify');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to open saved profile.');
    }
  };

  const handleSaveLabelEdit = async (profileCode: string) => {
    setIsSavingLabel(true);
    try {
      const trimmed = editingLabelDraft.trim();
      await saveSymbolicLabel(profileCode, trimmed);
      setResult(prev =>
        prev && prev.profileCode === profileCode
          ? { ...prev, referenceLabel: trimmed }
          : prev
      );
      setEditingLabelCode(null);
      await loadSavedProfiles();
    } finally {
      setIsSavingLabel(false);
    }
  };

  const handleDeleteRecord = async (profileCode: string) => {
    setRegistryErrorMsg(null);
    setDeletingCode(profileCode);
    try {
      const res = await deletePersonProfile(profileCode);
      if (!res.success) {
        setRegistryErrorMsg(res.error || `Failed to delete profile ${profileCode}.`);
        return;
      }
      if (result?.profileCode === profileCode) {
        setResult(null);
      }
      if (editingLabelCode === profileCode || editingLabelCode === `header:${profileCode}`) {
        setEditingLabelCode(null);
      }
      setConfirmDeleteCode(null);
      await loadSavedProfiles();
    } catch (err: any) {
      setRegistryErrorMsg(err?.message || `Failed to delete profile ${profileCode}.`);
    } finally {
      setDeletingCode(null);
    }
  };

  const endpointPath = result ? `/api/natal/v1/dump/${result.profileCode}` : '/api/natal/v1/dump';

  return (
    <div className="space-y-6">
      {/* Studio Header */}
      <div className="glass-panel rounded-2xl overflow-hidden">
        <div className="glass-header-slab p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">Natal v1 Studio</h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
              Local CPU horoscope generation from birth date, time, and place · Saves a PII-stripped text dump for LLM use
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 shrink-0 glass-control px-3 py-1.5 rounded-xl">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>Zero AI during generation</span>
            <span aria-hidden="true">·</span>
            <span>Zero PII in saved dump</span>
          </div>
        </div>
      </div>

      {/* Main Workspace Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Column: Minimum Input Form + Private App Link List */}
        <div className="xl:col-span-4 space-y-6">
          <form
            onSubmit={handleGenerate}
            className="glass-panel rounded-2xl overflow-hidden"
          >
            <div className="glass-header-slab p-4 sm:p-5">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Birth Parameters</h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                Calculated locally on CPU; Name, DOB, TOB, Place, and Age are stripped from the output file.
              </p>
            </div>

            <div className="p-5 space-y-4">
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Date of Birth</label>
                  <input
                    type="date"
                    required
                    value={dob}
                    onChange={e => setDob(e.target.value)}
                    className="w-full glass-control rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-white font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Time of Birth (24-hr with seconds)
                  </label>
                  <input
                    type="time"
                    step="1"
                    required
                    value={tob}
                    onChange={e => setTob(e.target.value)}
                    className="w-full glass-control rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-white font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Place of Birth (Offline City Lookup)
                  </label>
                  <input
                    type="text"
                    required
                    list="natal-v1-offline-cities"
                    value={place}
                    onChange={e => setPlace(e.target.value)}
                    placeholder="e.g. Madurai, Tamil Nadu, India"
                    className="w-full glass-control rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                  />
                  <datalist id="natal-v1-offline-cities">
                    {OFFLINE_CITIES_DB.map(c => (
                      <option key={`${c.city}-${c.country}`} value={`${c.city}, ${c.region}, ${c.country}`} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    <span className="flex items-center gap-1.5">
                      <Tag className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                      <span>Symbolic Person Label (Optional Alias)</span>
                    </span>
                    <span className="text-[10px] text-emerald-700 dark:text-emerald-400">App UI only</span>
                  </label>
                  <input
                    type="text"
                    value={referenceLabel}
                    onChange={e => setReferenceLabel(e.target.value)}
                    placeholder="e.g. Person A, Father, Client-1 (never sent to LLM)"
                    className="w-full glass-control rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                  />
                </div>
              </div>

              {/* Optional Settings Accordion */}
              <div className="pt-2 border-t border-slate-300/60 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => setShowAdvanced(!showAdvanced)}
                  className="flex items-center justify-between w-full text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-amber-700 dark:hover:text-amber-400 transition cursor-pointer py-1"
                >
                  <span className="flex items-center gap-1.5">
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>Calculation Options (Ayanamsa / Nodes / Coords)</span>
                  </span>
                  <span>{showAdvanced ? 'Hide' : 'Show'}</span>
                </button>

                {showAdvanced && (
                  <div className="mt-3 space-y-3 pt-3 border-t border-slate-300/50 dark:border-white/10">

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Ayanamsa</label>
                        <select
                          value={ayanamsa}
                          onChange={e => setAyanamsa(e.target.value as AyanamsaMode)}
                          className="w-full glass-control rounded-lg px-2.5 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                        >
                          <option value="lahiri" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">Lahiri (Chitra Paksha)</option>
                          <option value="kp" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">KP</option>
                          <option value="raman" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">Raman</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Rahu / Ketu</label>
                        <select
                          value={nodeMode}
                          onChange={e => setNodeMode(e.target.value as NodeMode)}
                          className="w-full glass-control rounded-lg px-2.5 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                        >
                          <option value="mean" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">Mean Node</option>
                          <option value="true" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">True Node</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">Lat (opt)</label>
                        <input
                          type="number"
                          step="0.0001"
                          value={manualLat}
                          onChange={e => setManualLat(e.target.value)}
                          placeholder="13.0827"
                          className="w-full glass-control rounded-lg px-2 py-1.5 text-xs text-slate-900 dark:text-white font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">Lon (opt)</label>
                        <input
                          type="number"
                          step="0.0001"
                          value={manualLon}
                          onChange={e => setManualLon(e.target.value)}
                          placeholder="80.2707"
                          className="w-full glass-control rounded-lg px-2 py-1.5 text-xs text-slate-900 dark:text-white font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">UTC Min</label>
                        <input
                          type="number"
                          value={manualTzOffset}
                          onChange={e => setManualTzOffset(e.target.value)}
                          placeholder="330"
                          className="w-full glass-control rounded-lg px-2 py-1.5 text-xs text-slate-900 dark:text-white font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                        />
                      </div>
                    </div>

                    <label className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer pt-1">
                      <input
                        type="checkbox"
                        checked={redactBirthBoundary}
                        onChange={e => setRedactBirthBoundary(e.target.checked)}
                        className="mt-0.5 accent-amber-500"
                      />
                      <span>
                        Mask MD #1 birth-day start boundary as <code className="font-mono text-amber-800 dark:text-amber-300">[BIRTH_ORIGIN]</code> so exact DOB cannot be inferred from Dasha #1 start date
                      </span>
                    </label>
                  </div>
                )}
              </div>

              {errorMsg && (
                <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-700 dark:text-red-200">
                  {errorMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={isGenerating}
                className="w-full py-2.5 px-4 rounded-xl glass-btn-primary disabled:opacity-60 text-slate-950 font-semibold text-sm transition cursor-pointer whitespace-nowrap"
              >
                {isGenerating ? 'Calculating Artifacts Locally...' : 'Generate Natal Artifacts'}
              </button>
            </div>
          </form>

          {/* Saved Private Links Registry */}
          <div className="glass-panel rounded-2xl overflow-hidden">
            <div className="glass-header-slab px-5 py-3.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Saved Local Links &amp; Run Gates</h3>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {hasAnyEnabledGate && (
                  <button
                    type="button"
                    disabled={lockingAll}
                    onClick={() => void handleLockAllGates()}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md glass-control text-[10px] font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-500/15 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    title="Disable all enabled Love, Career, and Asset run gates"
                  >
                    <Lock className="w-2.5 h-2.5" />
                    <span>{lockingAll ? 'Locking...' : 'Lock All'}</span>
                  </button>
                )}
                <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">{savedProfiles.length} stored</span>
              </div>
            </div>

            <div className="p-5 space-y-3">
              <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 px-3 py-2 text-[11px] leading-relaxed text-slate-700 dark:text-slate-300 flex items-start gap-2">
                <Lock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <span>
                  Love, Career &amp; Asset icons stay <strong>hidden &amp; Off</strong> by default. Turn a switch on to show its icon and allow <strong>1 run</strong>. Once a report is saved, the switch stays locked (<strong>Saved</strong>) until you delete that report.
                </span>
              </div>
              {registryErrorMsg && (
                <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-700 dark:text-red-200">
                  {registryErrorMsg}
                </div>
              )}

              <div className="divide-y divide-slate-300/50 dark:divide-white/10 max-h-[420px] overflow-y-auto pr-0.5">
                {!savedProfiles.some(p => p.profileCode === '001ME') && (
                  <div className="py-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap text-xs font-semibold text-slate-900 dark:text-white font-mono">
                          <span className="text-amber-700 dark:text-amber-400">001ME</span>
                          <span className="font-sans px-1.5 py-0.5 rounded glass-control text-[11px] text-amber-800 dark:text-amber-200">
                            {symbolicLabels['001ME'] || 'ME'}
                          </span>
                          <span className="font-sans text-[10px] text-slate-500 dark:text-slate-400">Baseline</span>
                        </div>
                      </div>
                    </div>
                    {renderGateControls('001ME', true)}
                  </div>
                )}

                {savedProfiles.length === 0 ? (
                  <p className="text-xs text-slate-600 dark:text-slate-400 py-3">
                    No Natal v1 profiles generated yet. Submit birth details above to store an LLM-ready file.
                  </p>
                ) : (
                  savedProfiles.map(rec => {
                    const hasCustomLabel = Boolean(rec.referenceLabel && rec.referenceLabel !== rec.profileCode);
                    const isEditingThis = editingLabelCode === rec.profileCode;
                    const isConfirmingDeleteThis = confirmDeleteCode === rec.profileCode;
                    const isDeletingThis = deletingCode === rec.profileCode;
                    return (
                      <div key={rec.profileCode} className="py-2.5 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => handleLoadExistingDump(rec)}
                            className="text-left min-w-0 flex-1 hover:text-amber-700 dark:hover:text-amber-300 transition cursor-pointer"
                          >
                            <div className="flex items-center gap-1.5 flex-wrap text-xs font-semibold text-slate-900 dark:text-white font-mono">
                              <span className="text-amber-700 dark:text-amber-400">{rec.profileCode}</span>
                              {hasCustomLabel && (
                                <span className="font-sans px-1.5 py-0.5 rounded glass-control text-[11px] text-amber-800 dark:text-amber-200 truncate max-w-[160px]">
                                  {rec.referenceLabel}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-600 dark:text-slate-400 truncate mt-0.5">
                              {rec.birthLagnaSign} · {rec.birthStar} P{rec.birthStarPada}
                            </div>
                          </button>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDeleteCode(null);
                                if (isEditingThis) {
                                  setEditingLabelCode(null);
                                } else {
                                  setEditingLabelCode(rec.profileCode);
                                  setEditingLabelDraft(hasCustomLabel ? rec.referenceLabel : '');
                                }
                              }}
                              title="Set or edit symbolic label"
                              className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-amber-700 dark:hover:text-amber-300 hover:bg-slate-200/70 dark:hover:bg-white/10 transition cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={isDeletingThis}
                              onClick={() => {
                                setEditingLabelCode(null);
                                setRegistryErrorMsg(null);
                                setConfirmDeleteCode(isConfirmingDeleteThis ? null : rec.profileCode);
                              }}
                              title="Delete saved profile, dump, and link"
                              className={`p-1.5 rounded-lg transition cursor-pointer disabled:opacity-50 ${
                                isConfirmingDeleteThis
                                  ? 'text-red-700 dark:text-red-300 bg-red-500/15'
                                  : 'text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-slate-200/70 dark:hover:bg-white/10'
                              }`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        {isConfirmingDeleteThis && (
                          <div className="flex items-center justify-between gap-2 rounded-lg bg-red-500/10 border border-red-500/30 px-2.5 py-1.5 text-[11px]">
                            <span className="text-red-800 dark:text-red-200 font-medium truncate">
                              Delete {rec.profileCode}{hasCustomLabel ? ` (${rec.referenceLabel})` : ''}?
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={isDeletingThis}
                                onClick={() => handleDeleteRecord(rec.profileCode)}
                                className="px-2 py-0.5 rounded bg-red-600 hover:bg-red-700 text-white font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                              >
                                {isDeletingThis ? 'Deleting...' : 'Confirm'}
                              </button>
                              <button
                                type="button"
                                disabled={isDeletingThis}
                                onClick={() => setConfirmDeleteCode(null)}
                                className="px-2 py-0.5 rounded glass-control text-slate-700 dark:text-slate-300 font-medium cursor-pointer whitespace-nowrap"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        )}
                        {isEditingThis && (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={editingLabelDraft}
                              onChange={e => setEditingLabelDraft(e.target.value)}
                              onKeyDown={e => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleSaveLabelEdit(rec.profileCode);
                                } else if (e.key === 'Escape') {
                                  setEditingLabelCode(null);
                                }
                              }}
                              placeholder="Symbolic label (app-only)"
                              className="flex-1 min-w-0 glass-control rounded-md px-2.5 py-1 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                              autoFocus
                            />
                            <button
                              type="button"
                              disabled={isSavingLabel}
                              onClick={() => handleSaveLabelEdit(rec.profileCode)}
                              className="p-1.5 rounded-md glass-btn-primary text-slate-950 cursor-pointer disabled:opacity-50"
                              title="Save label"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingLabelCode(null)}
                              className="p-1.5 rounded-md glass-control text-slate-700 dark:text-slate-300 cursor-pointer"
                              title="Cancel"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                        {renderGateControls(rec.profileCode, true)}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Generated Output Workspace */}
        <div className="xl:col-span-8 min-w-0">
          {!result ? (
            <div className="glass-panel rounded-2xl p-10 text-center space-y-3">
              <Compass className="w-8 h-8 text-amber-600 dark:text-amber-400 mx-auto" />
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">Ready for Local-CPU Horoscope Calculation</h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 max-w-lg mx-auto leading-relaxed">
                Enter Date of Birth, Time of Birth, and Place of Birth on the left, then submit to compute D1, D9, all 23 Vargas (D1–D144), 6-Fold Shadbala, Ashtakavarga + Sodhya Pindas, Yogas, Jaimini, and the full Vimshottari MD/AD/PD timeline locally — saving a PII-free text file ready for any LLM.
              </p>
            </div>
          ) : (
            <div className="glass-panel rounded-2xl overflow-hidden">
              {/* Top Output Summary + Actions */}
              <div className="glass-header-slab p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                    <span className="font-mono font-semibold text-amber-700 dark:text-amber-400">{result.profileCode}</span>
                    {editingLabelCode === `header:${result.profileCode}` ? (
                      <span className="inline-flex items-center gap-1">
                        <input
                          type="text"
                          value={editingLabelDraft}
                          onChange={e => setEditingLabelDraft(e.target.value)}
                          onKeyDown={e => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleSaveLabelEdit(result.profileCode);
                            } else if (e.key === 'Escape') {
                              setEditingLabelCode(null);
                            }
                          }}
                          placeholder="Symbolic label"
                          className="glass-control rounded px-2 py-0.5 text-xs text-slate-900 dark:text-white focus:outline-none w-44"
                          autoFocus
                        />
                        <button
                          type="button"
                          disabled={isSavingLabel}
                          onClick={() => handleSaveLabelEdit(result.profileCode)}
                          className="p-1 rounded glass-btn-primary text-slate-950 cursor-pointer"
                          title="Save label"
                        >
                          <Check className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingLabelCode(null)}
                          className="p-1 rounded glass-control text-slate-700 dark:text-slate-300 cursor-pointer"
                          title="Cancel"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingLabelCode(`header:${result.profileCode}`);
                          setEditingLabelDraft(result.referenceLabel || '');
                        }}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded glass-control hover:brightness-105 text-[11px] text-amber-800 dark:text-amber-200 cursor-pointer transition"
                        title="Mark or edit symbolic label (stored locally, never sent to LLM)"
                      >
                        <Tag className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                        <span>{result.referenceLabel ? result.referenceLabel : 'Add Symbolic Label'}</span>
                        <Edit3 className="w-2.5 h-2.5 text-slate-500 dark:text-slate-400" />
                      </button>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="font-mono truncate">{result.dumpFileRelativePath}</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-emerald-700 dark:text-emerald-400 font-medium">PII Stripped (Safe for LLM)</span>
                  </div>
                  {result.chart && (
                    <div className="text-xs text-slate-700 dark:text-slate-300">
                      Lagna: {result.chart.ephemeris.lagna.signName} {result.chart.ephemeris.lagna.degShortStr}
                      <span className="mx-2 text-slate-400 dark:text-slate-600">|</span>
                      Moon: {result.chart.ephemeris.planets['Moon'].signName} ({result.chart.ephemeris.planets['Moon'].nakshatra} P{result.chart.ephemeris.planets['Moon'].pada})
                      <span className="mx-2 text-slate-400 dark:text-slate-600">|</span>
                      Dasha: {result.chart.dashaBalance.startingMdLord} ({result.chart.dashaBalance.balanceYears}y {result.chart.dashaBalance.balanceMonths}m {result.chart.dashaBalance.balanceDays}d)
                    </div>
                  )}
                  <div className="pt-1 flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      One-Shot Generate:
                    </span>
                    {renderGateControls(result.profileCode, false)}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleCopy(result.dumpText, 'dump')}
                    className="glass-control flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-900 dark:text-white hover:brightness-105 transition cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {copiedKey === 'dump' ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />}
                    <span>{copiedKey === 'dump' ? 'Copied' : 'Copy LLM Dump'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDownloadTxt(`${result.profileCode}_natal_v1.txt`, result.dumpText)}
                    className="glass-control flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-900 dark:text-white hover:brightness-105 transition cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    <span>Download .txt</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleCopy(`${window.location.origin}${endpointPath}`, 'url')}
                    className="glass-control flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-200 hover:brightness-105 transition cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {copiedKey === 'url' ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <FileText className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />}
                    <span>{copiedKey === 'url' ? 'Copied URL' : 'Copy Endpoint'}</span>
                  </button>

                  {confirmDeleteCode === `header:${result.profileCode}` ? (
                    <div className="flex items-center gap-1.5 rounded-lg bg-red-500/10 border border-red-500/35 px-2.5 py-1 shrink-0">
                      <span className="text-[11px] font-semibold text-red-700 dark:text-red-200 whitespace-nowrap">
                        Delete {result.profileCode}?
                      </span>
                      <button
                        type="button"
                        disabled={deletingCode === result.profileCode}
                        onClick={() => handleDeleteRecord(result.profileCode)}
                        className="px-2 py-0.5 rounded bg-red-600 hover:bg-red-700 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        {deletingCode === result.profileCode ? 'Deleting...' : 'Confirm'}
                      </button>
                      <button
                        type="button"
                        disabled={deletingCode === result.profileCode}
                        onClick={() => setConfirmDeleteCode(null)}
                        className="px-2 py-0.5 rounded glass-control text-slate-700 dark:text-slate-300 text-[11px] font-medium cursor-pointer whitespace-nowrap"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={deletingCode === result.profileCode}
                      onClick={() => {
                        setEditingLabelCode(null);
                        setRegistryErrorMsg(null);
                        setConfirmDeleteCode(`header:${result.profileCode}`);
                      }}
                      className="glass-control flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-red-700 dark:text-red-300 hover:bg-red-500/15 transition cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                      title="Delete this Natal v1 profile and all associated artifacts"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete Profile</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Segmented Viewer Navigation */}
              <div className="px-5 py-3 border-b border-slate-300/60 dark:border-white/10 glass-subpanel flex flex-wrap items-center gap-1.5">
                {[
                  { id: 'd1_verify', label: 'D1 Chart & Verification', enabled: Boolean(result.chart) },
                  { id: 'all_south', label: 'All 23 South Indian Charts', enabled: Boolean(result.chart) },
                  { id: 'dump', label: 'LLM Text Dump', enabled: true },
                  { id: 'shadbala', label: '6-Fold Shadbala', enabled: Boolean(result.chart) },
                  { id: 'ashtakavarga', label: 'Ashtakavarga & Sodhya Pindas', enabled: Boolean(result.chart) },
                  { id: 'yogas_dasha', label: 'Yogas, Jaimini & Dasha', enabled: Boolean(result.chart) }
                ].map(t => (
                  <button
                    key={t.id}
                    type="button"
                    disabled={!t.enabled}
                    onClick={() => setActiveTab(t.id as OutputTab)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                      activeTab === t.id
                        ? 'glass-btn-primary text-slate-950 font-semibold'
                        : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-white/40 dark:hover:bg-white/10'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {/* Tab Content */}
              <div className="p-5">
                {activeTab === 'd1_verify' && result.chart && (
                  <div className="space-y-6">
                    <SouthIndianChartCard
                      varga={result.chart.vargas['D1']}
                      chart={result.chart}
                      profileCode={result.profileCode}
                      symbolicLabel={result.referenceLabel}
                    />
                    <D1VerificationPanel chart={result.chart} />
                  </div>
                )}

                {activeTab === 'all_south' && result.chart && (
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="glass-segmented flex items-center gap-1.5 p-1 rounded-xl">
                        <button
                          type="button"
                          onClick={() => setVargaViewMode('all_grid')}
                          className={`px-3 py-1 rounded-lg text-xs font-medium transition cursor-pointer whitespace-nowrap ${
                            vargaViewMode === 'all_grid'
                              ? 'glass-btn-primary text-slate-950 font-semibold'
                              : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          All {result.chart.vargaOrder.length} Charts Grid
                        </button>
                        <button
                          type="button"
                          onClick={() => setVargaViewMode('single')}
                          className={`px-3 py-1 rounded-lg text-xs font-medium transition cursor-pointer whitespace-nowrap ${
                            vargaViewMode === 'single'
                              ? 'glass-btn-primary text-slate-950 font-semibold'
                              : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          Single Chart Inspector
                        </button>
                      </div>

                      {vargaViewMode === 'single' && (
                        <div className="flex flex-wrap gap-1.5">
                          {result.chart.vargaOrder.map(code => (
                            <button
                              key={code}
                              type="button"
                              onClick={() => setSelectedVargaCode(code)}
                              className={`px-2.5 py-1 rounded-lg text-xs font-mono transition cursor-pointer whitespace-nowrap ${
                                selectedVargaCode === code
                                  ? 'glass-btn-primary text-slate-950 font-semibold'
                                  : 'glass-control text-slate-700 dark:text-slate-300 hover:brightness-105'
                              }`}
                            >
                              {code}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {vargaViewMode === 'all_grid' ? (
                      <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-4">
                        {result.chart.vargaOrder.map(code => {
                          const vc = result.chart!.vargas[code];
                          if (!vc) return null;
                          return (
                            <SouthIndianChartCard
                              key={code}
                              varga={vc}
                              chart={result.chart!}
                              compact
                              profileCode={result.profileCode}
                              symbolicLabel={result.referenceLabel}
                              onSelectChart={c => {
                                setSelectedVargaCode(c);
                                setVargaViewMode('single');
                              }}
                            />
                          );
                        })}
                      </div>
                    ) : (
                      (() => {
                        const vc = result.chart.vargas[selectedVargaCode];
                        if (!vc) return null;
                        return (
                          <div className="space-y-5">
                            <SouthIndianChartCard
                              varga={vc}
                              chart={result.chart}
                              profileCode={result.profileCode}
                              symbolicLabel={result.referenceLabel}
                            />
                            <div className="glass-table-wrap overflow-x-auto rounded-xl">
                              <table className="w-full text-xs text-left border-collapse">
                                <thead className="glass-thead text-slate-700 dark:text-slate-300">
                                  <tr>
                                    <th className="py-2.5 px-3 font-bold">House</th>
                                    <th className="py-2.5 px-3 font-bold">Sign</th>
                                    <th className="py-2.5 px-3 font-bold">Placed Bodies &amp; Varga Degrees</th>
                                  </tr>
                                </thead>
                                <tbody className="glass-tbody">
                                  {vc.houses.map(h => (
                                    <tr key={h.house}>
                                      <td className="py-2 px-3 font-mono tabular-nums text-amber-700 dark:text-amber-400">H{h.house}</td>
                                      <td className="py-2 px-3 text-slate-900 dark:text-slate-200 whitespace-nowrap">{h.signName}</td>
                                      <td className="py-2 px-3 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                        {h.bodies.length === 0
                                          ? '—'
                                          : h.bodies.map(b => `${b.body}${b.isRetrograde ? '(R)' : ''} ${b.degStr}`).join(' · ')}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        );
                      })()
                    )}
                  </div>
                )}

                {activeTab === 'dump' && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                      <span>Endpoint: <code className="font-mono text-slate-900 dark:text-slate-200">{endpointPath}</code></span>
                      <span className="font-mono tabular-nums">{result.dumpText.split('\n').length} lines · {result.dumpText.length.toLocaleString()} chars</span>
                    </div>
                    <pre className="glass-subpanel rounded-xl p-4 text-xs font-mono text-slate-800 dark:text-slate-200 overflow-x-auto max-h-[680px] overflow-y-auto leading-relaxed whitespace-pre">
                      {result.dumpText}
                    </pre>
                  </div>
                )}

                {activeTab === 'shadbala' && result.chart && (
                  <div className="glass-table-wrap overflow-x-auto rounded-xl">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead className="glass-thead text-slate-700 dark:text-slate-300">
                        <tr>
                          <th className="py-2.5 px-3 font-bold">Planet</th>
                          <th className="py-2.5 px-2 text-right font-bold">Ratio</th>
                          <th className="py-2.5 px-2 text-right font-bold">Total / Req</th>
                          <th className="py-2.5 px-2 text-right font-bold">Sthana</th>
                          <th className="py-2.5 px-2 text-right font-bold">Dig</th>
                          <th className="py-2.5 px-2 text-right font-bold">Kaala</th>
                          <th className="py-2.5 px-2 text-right font-bold">Cheshta</th>
                          <th className="py-2.5 px-2 text-right font-bold">Naisargika</th>
                          <th className="py-2.5 px-2 text-right font-bold">Drik</th>
                          <th className="py-2.5 px-3 text-right font-bold">Vimsopaka (16)</th>
                        </tr>
                      </thead>
                      <tbody className="glass-tbody font-mono tabular-nums">
                        {result.chart.shadbala.map(s => (
                          <tr key={s.planet}>
                            <td className="py-2.5 px-3 font-sans font-semibold text-slate-900 dark:text-white">
                              {s.planet}
                              <span className={`ml-2 text-[11px] ${s.status === 'Strong' ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
                                {s.status}
                              </span>
                            </td>
                            <td className="py-2.5 px-2 text-right text-amber-700 dark:text-amber-300">{s.ratio.toFixed(2)}</td>
                            <td className="py-2.5 px-2 text-right text-slate-900 dark:text-slate-200">{s.total.toFixed(1)} / {s.required}</td>
                            <td className="py-2.5 px-2 text-right text-slate-700 dark:text-slate-300">{s.sthana.toFixed(1)}</td>
                            <td className="py-2.5 px-2 text-right text-slate-700 dark:text-slate-300">{s.dig.toFixed(1)}</td>
                            <td className="py-2.5 px-2 text-right text-slate-700 dark:text-slate-300">{s.kaala.toFixed(1)}</td>
                            <td className="py-2.5 px-2 text-right text-slate-700 dark:text-slate-300">{s.cheshta.toFixed(1)}</td>
                            <td className="py-2.5 px-2 text-right text-slate-700 dark:text-slate-300">{s.naisargika.toFixed(1)}</td>
                            <td className="py-2.5 px-2 text-right text-slate-700 dark:text-slate-300">{s.drik.toFixed(1)}</td>
                            <td className="py-2.5 px-3 text-right text-slate-900 dark:text-slate-200">{s.shodashavargaVimsopaka} ({s.shodashavargaAmsa})</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {activeTab === 'ashtakavarga' && result.chart && (
                  <div className="space-y-6">
                    <div className="glass-table-wrap overflow-x-auto rounded-xl">
                      <table className="w-full text-xs text-left border-collapse">
                        <thead className="glass-thead text-slate-700 dark:text-slate-300">
                          <tr>
                            <th className="py-2.5 px-3 font-bold">Table</th>
                            {Array.from({ length: 12 }, (_, i) => i + 1).map(h => (
                              <th key={h} className="py-2.5 px-1.5 text-right font-mono font-bold">L{h}</th>
                            ))}
                            <th className="py-2.5 px-3 text-right font-bold">Sum</th>
                          </tr>
                        </thead>
                        <tbody className="glass-tbody font-mono tabular-nums">
                          {['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn'].map(pl => (
                            <tr key={pl}>
                              <td className="py-2 px-3 font-sans font-medium text-slate-900 dark:text-slate-200">BAV {pl}</td>
                              {Array.from({ length: 12 }, (_, i) => {
                                const sIdx = ((result.chart!.ephemeris.lagna.signIndex + i) % 12) + 1;
                                return (
                                  <td key={i} className="py-2 px-1.5 text-right text-slate-700 dark:text-slate-300">
                                    {result.chart!.ashtakavarga.bavByPlanet[pl][sIdx]}
                                  </td>
                                );
                              })}
                              <td className="py-2 px-3 text-right text-amber-700 dark:text-amber-300">
                                {result.chart!.ashtakavarga.bavTotals[pl]}
                              </td>
                            </tr>
                          ))}
                          <tr className="bg-amber-500/10 font-semibold">
                            <td className="py-2.5 px-3 font-sans text-slate-900 dark:text-white">SAV Total</td>
                            {Array.from({ length: 12 }, (_, i) => {
                              const sIdx = ((result.chart!.ephemeris.lagna.signIndex + i) % 12) + 1;
                              const val = result.chart!.ashtakavarga.savBySign[sIdx];
                              return (
                                <td key={i} className={`py-2.5 px-1.5 text-right ${val >= 28 ? 'text-emerald-700 dark:text-emerald-400' : val < 25 ? 'text-amber-700 dark:text-amber-400' : 'text-slate-900 dark:text-slate-200'}`}>
                                  {val}
                                </td>
                              );
                            })}
                            <td className="py-2.5 px-3 text-right text-slate-900 dark:text-white">{result.chart.ashtakavarga.savTotal}</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    <div>
                      <h4 className="text-xs font-semibold text-slate-900 dark:text-white mb-2">Sodhya Pindas (Trikona + Ekadhipatya Reduced)</h4>
                      <div className="glass-table-wrap overflow-x-auto rounded-xl">
                        <table className="w-full text-xs text-left border-collapse">
                          <thead className="glass-thead text-slate-700 dark:text-slate-300">
                            <tr>
                              <th className="py-2.5 px-3 font-bold">Planet</th>
                              <th className="py-2.5 px-2 text-right font-bold">Rasi Pinda</th>
                              <th className="py-2.5 px-2 text-right font-bold">Graha Pinda</th>
                              <th className="py-2.5 px-2 text-right font-bold">Sodhya Pinda</th>
                              <th className="py-2.5 px-3 text-right font-bold">Strength %</th>
                            </tr>
                          </thead>
                          <tbody className="glass-tbody font-mono tabular-nums">
                            {result.chart.ashtakavarga.sodhyaPindas.map(sp => (
                              <tr key={sp.planet}>
                                <td className="py-2 px-3 font-sans text-slate-900 dark:text-slate-200">{sp.planet}</td>
                                <td className="py-2 px-2 text-right text-slate-700 dark:text-slate-300">{sp.rasiPinda}</td>
                                <td className="py-2 px-2 text-right text-slate-700 dark:text-slate-300">{sp.grahaPinda}</td>
                                <td className="py-2 px-2 text-right text-amber-700 dark:text-amber-300">{sp.sodhyaPinda}</td>
                                <td className="py-2 px-3 text-right text-slate-900 dark:text-slate-200">{sp.pct}%</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}

                {activeTab === 'yogas_dasha' && result.chart && (
                  <div className="space-y-5 text-xs">
                    <div className="space-y-2">
                      <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Yogas &amp; Doshas</h4>
                      <div className="space-y-1 text-slate-700 dark:text-slate-300">
                        {result.chart.rajaYogas.map((ry, i) => (
                          <div key={i}><span className="text-amber-700 dark:text-amber-300 font-medium">{ry.name}:</span> {ry.condition}</div>
                        ))}
                        {result.chart.generalYogas.map((gy, i) => (
                          <div key={i}><span className="text-emerald-700 dark:text-emerald-400 font-medium">{gy.name}:</span> {gy.condition}</div>
                        ))}
                        {result.chart.doshas.map((d, i) => (
                          <div key={i}><span className="text-red-700 dark:text-red-300 font-medium">{d.name} ({d.status}):</span> {d.reasons.join('; ')}</div>
                        ))}
                      </div>
                    </div>

                    <div className="pt-4 border-t border-slate-300/60 dark:border-white/10 space-y-2">
                      <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Jaimini &amp; Special Lagnas</h4>
                      <div className="font-mono text-slate-700 dark:text-slate-300 leading-relaxed">
                        {result.chart.jaiminiKarakas.map(k => `${k.rank}:${k.planet}(${k.degStr}, L${k.hL})`).join(' · ')}
                      </div>
                      <div className="font-mono text-slate-600 dark:text-slate-400">
                        Karakamsa: {result.chart.karakamsa.signName} (L{result.chart.karakamsa.hL} / D9 H{result.chart.karakamsa.hD9})
                      </div>
                      <div className="font-mono text-slate-600 dark:text-slate-400">
                        Arudhas: {result.chart.arudhas.map(a => `${a.label}=${a.signName}(L${a.hL})`).join(' · ')}
                      </div>
                    </div>

                    <div className="pt-4 border-t border-slate-300/60 dark:border-white/10 space-y-2">
                      <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Mahadasha Timeline Summary</h4>
                      <div className="glass-table-wrap overflow-x-auto rounded-xl">
                        <table className="w-full text-xs text-left border-collapse">
                          <thead className="glass-thead text-slate-700 dark:text-slate-300">
                            <tr>
                              <th className="py-2 px-3 font-bold">MD #</th>
                              <th className="py-2 px-3 font-bold">Lord</th>
                              <th className="py-2 px-3 font-bold">Period</th>
                              <th className="py-2 px-3 text-right font-bold">Days</th>
                            </tr>
                          </thead>
                          <tbody className="glass-tbody font-mono tabular-nums">
                            {result.chart.dashaTimeline.map(md => (
                              <tr key={md.index}>
                                <td className="py-2 px-3 text-slate-500 dark:text-slate-400">#{md.index}</td>
                                <td className="py-2 px-3 font-sans text-slate-900 dark:text-white">{md.mdLord}</td>
                                <td className="py-2 px-3 text-slate-700 dark:text-slate-300">
                                  {redactBirthBoundary && md.index === 1 ? '[BIRTH_ORIGIN]' : md.startDate} .. {md.endDate}
                                </td>
                                <td className="py-2 px-3 text-right text-slate-600 dark:text-slate-400">{md.totalDays}d</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
