import React, { useEffect, useState } from 'react';
import {
  Check,
  Compass,
  Copy,
  Download,
  Edit3,
  FileText,
  ShieldCheck,
  Tag,
  Trash2,
  SlidersHorizontal,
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
import { saveSymbolicLabel } from '../natal_v1/symbolicLabelsClient';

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

  useEffect(() => {
    loadSavedProfiles();
  }, []);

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
    try {
      const res = await fetch(`/api/natal/v1/profiles/${encodeURIComponent(profileCode)}`, {
        method: 'DELETE'
      });
      if (res.ok) {
        if (result?.profileCode === profileCode) {
          setResult(null);
        }
        await loadSavedProfiles();
        // === [ADDON: NATAL_V1_START] ===
        window.dispatchEvent(new CustomEvent('astro-persons-updated'));
        // === [ADDON: NATAL_V1_END] ===
      }
    } catch {}
  };

  const endpointPath = result ? `/api/natal/v1/dump/${result.profileCode}` : '/api/natal/v1/dump';

  return (
    <div className="space-y-6">
      {/* Studio Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-800">
        <div>
          <h2 className="text-xl font-bold text-white tracking-tight">Natal v1 Studio</h2>
          <p className="text-xs text-slate-400 mt-1">
            Local CPU horoscope generation from birth date, time, and place · Saves a PII-stripped text dump for LLM use
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-400 shrink-0">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>Zero AI during generation</span>
          <span aria-hidden="true">·</span>
          <span>Zero PII in saved dump</span>
        </div>
      </div>

      {/* Main Workspace Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Column: Minimum Input Form + Private App Link List */}
        <div className="xl:col-span-4 space-y-6">
          <form
            onSubmit={handleGenerate}
            className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 space-y-4"
          >
            <div className="pb-3 border-b border-slate-800">
              <h3 className="text-sm font-semibold text-white">Birth Parameters</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Calculated locally on CPU; Name, DOB, TOB, Place, and Age are stripped from the output file.
              </p>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Date of Birth</label>
                <input
                  type="date"
                  required
                  value={dob}
                  onChange={e => setDob(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white font-mono tabular-nums focus:outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Time of Birth (24-hr with seconds)
                </label>
                <input
                  type="time"
                  step="1"
                  required
                  value={tob}
                  onChange={e => setTob(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white font-mono tabular-nums focus:outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Place of Birth (Offline City Lookup)
                </label>
                <input
                  type="text"
                  required
                  list="natal-v1-offline-cities"
                  value={place}
                  onChange={e => setPlace(e.target.value)}
                  placeholder="e.g. Madurai, Tamil Nadu, India"
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-400"
                />
                <datalist id="natal-v1-offline-cities">
                  {OFFLINE_CITIES_DB.map(c => (
                    <option key={`${c.city}-${c.country}`} value={`${c.city}, ${c.region}, ${c.country}`} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="flex items-center justify-between text-xs font-medium text-slate-300 mb-1">
                  <span className="flex items-center gap-1.5">
                    <Tag className="w-3.5 h-3.5 text-amber-400" />
                    <span>Symbolic Person Label (Optional Alias)</span>
                  </span>
                  <span className="text-[10px] text-emerald-400">App UI only</span>
                </label>
                <input
                  type="text"
                  value={referenceLabel}
                  onChange={e => setReferenceLabel(e.target.value)}
                  placeholder="e.g. Person A, Father, Client-1 (never sent to LLM)"
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-400"
                />
              </div>
            </div>

            {/* Optional Settings Accordion */}
            <div className="pt-2 border-t border-slate-800/80">
              <button
                type="button"
                onClick={() => setShowAdvanced(!showAdvanced)}
                className="flex items-center justify-between w-full text-xs font-medium text-slate-300 hover:text-amber-400 transition cursor-pointer py-1"
              >
                <span className="flex items-center gap-1.5">
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Calculation Options (Ayanamsa / Nodes / Coords)</span>
                </span>
                <span>{showAdvanced ? 'Hide' : 'Show'}</span>
              </button>

              {showAdvanced && (
                <div className="mt-3 space-y-3 pt-3 border-t border-slate-800/60">

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">Ayanamsa</label>
                      <select
                        value={ayanamsa}
                        onChange={e => setAyanamsa(e.target.value as AyanamsaMode)}
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
                      >
                        <option value="lahiri">Lahiri (Chitra Paksha)</option>
                        <option value="kp">KP</option>
                        <option value="raman">Raman</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">Rahu / Ketu</label>
                      <select
                        value={nodeMode}
                        onChange={e => setNodeMode(e.target.value as NodeMode)}
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
                      >
                        <option value="mean">Mean Node</option>
                        <option value="true">True Node</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Lat (opt)</label>
                      <input
                        type="number"
                        step="0.0001"
                        value={manualLat}
                        onChange={e => setManualLat(e.target.value)}
                        placeholder="13.0827"
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white font-mono tabular-nums focus:outline-none focus:border-amber-400"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Lon (opt)</label>
                      <input
                        type="number"
                        step="0.0001"
                        value={manualLon}
                        onChange={e => setManualLon(e.target.value)}
                        placeholder="80.2707"
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white font-mono tabular-nums focus:outline-none focus:border-amber-400"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">UTC Min</label>
                      <input
                        type="number"
                        value={manualTzOffset}
                        onChange={e => setManualTzOffset(e.target.value)}
                        placeholder="330"
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white font-mono tabular-nums focus:outline-none focus:border-amber-400"
                      />
                    </div>
                  </div>

                  <label className="flex items-start gap-2 text-xs text-slate-300 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={redactBirthBoundary}
                      onChange={e => setRedactBirthBoundary(e.target.checked)}
                      className="mt-0.5 accent-amber-500"
                    />
                    <span>
                      Mask MD #1 birth-day start boundary as <code className="font-mono text-amber-300">[BIRTH_ORIGIN]</code> so exact DOB cannot be inferred from Dasha #1 start date
                    </span>
                  </label>
                </div>
              )}
            </div>

            {errorMsg && (
              <div className="p-3 rounded-lg bg-red-950/50 border border-red-800/80 text-xs text-red-200">
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={isGenerating}
              className="w-full py-2.5 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 font-semibold text-sm transition cursor-pointer whitespace-nowrap"
            >
              {isGenerating ? 'Calculating Artifacts Locally...' : 'Generate Natal Artifacts'}
            </button>
          </form>

          {/* Saved Private Links Registry */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <h3 className="text-sm font-semibold text-white">Saved Local Links</h3>
              <span className="text-xs font-mono tabular-nums text-slate-400">{savedProfiles.length} stored</span>
            </div>

            {savedProfiles.length === 0 ? (
              <p className="text-xs text-slate-400 py-2">
                No Natal v1 profiles generated yet. Submit birth details above to store an LLM-ready file.
              </p>
            ) : (
              <div className="divide-y divide-slate-800/70 max-h-80 overflow-y-auto">
                {savedProfiles.map(rec => {
                  const hasCustomLabel = Boolean(rec.referenceLabel && rec.referenceLabel !== rec.profileCode);
                  const isEditingThis = editingLabelCode === rec.profileCode;
                  return (
                    <div key={rec.profileCode} className="py-2.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => handleLoadExistingDump(rec)}
                          className="text-left min-w-0 flex-1 hover:text-amber-300 transition cursor-pointer"
                        >
                          <div className="flex items-center gap-1.5 flex-wrap text-xs font-semibold text-white font-mono">
                            <span className="text-amber-400">{rec.profileCode}</span>
                            {hasCustomLabel && (
                              <span className="font-sans px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-[11px] text-amber-200 truncate max-w-[160px]">
                                {rec.referenceLabel}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400 truncate mt-0.5">
                            {rec.birthLagnaSign} · {rec.birthStar} P{rec.birthStarPada}
                          </div>
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              if (isEditingThis) {
                                setEditingLabelCode(null);
                              } else {
                                setEditingLabelCode(rec.profileCode);
                                setEditingLabelDraft(hasCustomLabel ? rec.referenceLabel : '');
                              }
                            }}
                            title="Set or edit symbolic label"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-amber-300 hover:bg-slate-800 transition cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteRecord(rec.profileCode)}
                            title="Delete saved dump and link"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-400 hover:bg-slate-800 transition cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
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
                            className="flex-1 min-w-0 bg-slate-950 border border-amber-500/50 rounded-md px-2.5 py-1 text-xs text-white focus:outline-none focus:border-amber-400"
                            autoFocus
                          />
                          <button
                            type="button"
                            disabled={isSavingLabel}
                            onClick={() => handleSaveLabelEdit(rec.profileCode)}
                            className="p-1.5 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 cursor-pointer disabled:opacity-50"
                            title="Save label"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingLabelCode(null)}
                            className="p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                            title="Cancel"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Generated Output Workspace */}
        <div className="xl:col-span-8 min-w-0">
          {!result ? (
            <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-10 text-center space-y-3">
              <Compass className="w-8 h-8 text-amber-400 mx-auto" />
              <h3 className="text-base font-semibold text-white">Ready for Local-CPU Horoscope Calculation</h3>
              <p className="text-xs text-slate-400 max-w-lg mx-auto leading-relaxed">
                Enter Date of Birth, Time of Birth, and Place of Birth on the left, then submit to compute D1, D9, all 23 Vargas (D1–D144), 6-Fold Shadbala, Ashtakavarga + Sodhya Pindas, Yogas, Jaimini, and the full Vimshottari MD/AD/PD timeline locally — saving a PII-free text file ready for any LLM.
              </p>
            </div>
          ) : (
            <div className="bg-slate-900/90 border border-slate-800 rounded-xl overflow-hidden">
              {/* Top Output Summary + Actions */}
              <div className="p-5 border-b border-slate-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                    <span className="font-mono font-semibold text-amber-400">{result.profileCode}</span>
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
                          className="bg-slate-950 border border-amber-500/50 rounded px-2 py-0.5 text-xs text-white focus:outline-none focus:border-amber-400 w-44"
                          autoFocus
                        />
                        <button
                          type="button"
                          disabled={isSavingLabel}
                          onClick={() => handleSaveLabelEdit(result.profileCode)}
                          className="p-1 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 cursor-pointer"
                          title="Save label"
                        >
                          <Check className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingLabelCode(null)}
                          className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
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
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] text-amber-200 cursor-pointer transition"
                        title="Mark or edit symbolic label (stored locally, never sent to LLM)"
                      >
                        <Tag className="w-3 h-3 text-amber-400" />
                        <span>{result.referenceLabel ? result.referenceLabel : 'Add Symbolic Label'}</span>
                        <Edit3 className="w-2.5 h-2.5 text-slate-400" />
                      </button>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="font-mono truncate">{result.dumpFileRelativePath}</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-emerald-400 font-medium">PII Stripped (Safe for LLM)</span>
                  </div>
                  {result.chart && (
                    <div className="text-xs text-slate-300">
                      Lagna: {result.chart.ephemeris.lagna.signName} {result.chart.ephemeris.lagna.degShortStr}
                      <span className="mx-2 text-slate-600">|</span>
                      Moon: {result.chart.ephemeris.planets['Moon'].signName} ({result.chart.ephemeris.planets['Moon'].nakshatra} P{result.chart.ephemeris.planets['Moon'].pada})
                      <span className="mx-2 text-slate-600">|</span>
                      Dasha: {result.chart.dashaBalance.startingMdLord} ({result.chart.dashaBalance.balanceYears}y {result.chart.dashaBalance.balanceMonths}m {result.chart.dashaBalance.balanceDays}d)
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleCopy(result.dumpText, 'dump')}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-white border border-slate-700 transition cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {copiedKey === 'dump' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-amber-400" />}
                    <span>{copiedKey === 'dump' ? 'Copied' : 'Copy LLM Dump'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDownloadTxt(`${result.profileCode}_natal_v1.txt`, result.dumpText)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-white border border-slate-700 transition cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5 text-amber-400" />
                    <span>Download .txt</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleCopy(`${window.location.origin}${endpointPath}`, 'url')}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 border border-slate-700 transition cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {copiedKey === 'url' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <FileText className="w-3.5 h-3.5 text-slate-400" />}
                    <span>{copiedKey === 'url' ? 'Copied URL' : 'Copy Endpoint'}</span>
                  </button>
                </div>
              </div>

              {/* Segmented Viewer Navigation */}
              <div className="px-5 py-3 border-b border-slate-800 bg-slate-950/50 flex flex-wrap items-center gap-1.5">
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
                        ? 'bg-amber-500 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:text-white hover:bg-slate-800'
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
                      <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 p-1 rounded-lg">
                        <button
                          type="button"
                          onClick={() => setVargaViewMode('all_grid')}
                          className={`px-3 py-1 rounded text-xs font-medium transition cursor-pointer whitespace-nowrap ${
                            vargaViewMode === 'all_grid'
                              ? 'bg-amber-500 text-slate-950 font-semibold'
                              : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          All {result.chart.vargaOrder.length} Charts Grid
                        </button>
                        <button
                          type="button"
                          onClick={() => setVargaViewMode('single')}
                          className={`px-3 py-1 rounded text-xs font-medium transition cursor-pointer whitespace-nowrap ${
                            vargaViewMode === 'single'
                              ? 'bg-amber-500 text-slate-950 font-semibold'
                              : 'text-slate-300 hover:text-white'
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
                              className={`px-2.5 py-1 rounded text-xs font-mono transition cursor-pointer whitespace-nowrap ${
                                selectedVargaCode === code
                                  ? 'bg-amber-500 text-slate-950 font-semibold'
                                  : 'bg-slate-950 text-slate-300 border border-slate-800 hover:border-slate-600'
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
                            <div className="overflow-x-auto bg-slate-950 border border-slate-800 rounded-xl p-4">
                              <table className="w-full text-xs text-left border-collapse">
                                <thead>
                                  <tr className="border-b border-slate-800 text-slate-400">
                                    <th className="py-2 pr-3 font-medium">House</th>
                                    <th className="py-2 pr-3 font-medium">Sign</th>
                                    <th className="py-2 font-medium">Placed Bodies & Varga Degrees</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-800/60">
                                  {vc.houses.map(h => (
                                    <tr key={h.house} className="hover:bg-slate-800/30">
                                      <td className="py-2 pr-3 font-mono tabular-nums text-amber-400">H{h.house}</td>
                                      <td className="py-2 pr-3 text-slate-200 whitespace-nowrap">{h.signName}</td>
                                      <td className="py-2 font-mono tabular-nums text-slate-300">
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
                    <div className="flex items-center justify-between text-xs text-slate-400">
                      <span>Endpoint: <code className="font-mono text-slate-200">{endpointPath}</code></span>
                      <span className="font-mono tabular-nums">{result.dumpText.split('\n').length} lines · {result.dumpText.length.toLocaleString()} chars</span>
                    </div>
                    <pre className="bg-slate-950 border border-slate-800 rounded-lg p-4 text-xs font-mono text-slate-200 overflow-x-auto max-h-[680px] overflow-y-auto leading-relaxed whitespace-pre">
                      {result.dumpText}
                    </pre>
                  </div>
                )}

                {activeTab === 'shadbala' && result.chart && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-800 text-slate-400">
                          <th className="py-2 pr-3 font-medium">Planet</th>
                          <th className="py-2 px-2 text-right font-medium">Ratio</th>
                          <th className="py-2 px-2 text-right font-medium">Total / Req</th>
                          <th className="py-2 px-2 text-right font-medium">Sthana</th>
                          <th className="py-2 px-2 text-right font-medium">Dig</th>
                          <th className="py-2 px-2 text-right font-medium">Kaala</th>
                          <th className="py-2 px-2 text-right font-medium">Cheshta</th>
                          <th className="py-2 px-2 text-right font-medium">Naisargika</th>
                          <th className="py-2 px-2 text-right font-medium">Drik</th>
                          <th className="py-2 pl-2 text-right font-medium">Vimsopaka (16)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
                        {result.chart.shadbala.map(s => (
                          <tr key={s.planet} className="hover:bg-slate-800/30">
                            <td className="py-2.5 pr-3 font-sans font-semibold text-white">
                              {s.planet}
                              <span className={`ml-2 text-[11px] ${s.status === 'Strong' ? 'text-emerald-400' : 'text-amber-400'}`}>
                                {s.status}
                              </span>
                            </td>
                            <td className="py-2.5 px-2 text-right text-amber-300">{s.ratio.toFixed(2)}</td>
                            <td className="py-2.5 px-2 text-right text-slate-200">{s.total.toFixed(1)} / {s.required}</td>
                            <td className="py-2.5 px-2 text-right text-slate-300">{s.sthana.toFixed(1)}</td>
                            <td className="py-2.5 px-2 text-right text-slate-300">{s.dig.toFixed(1)}</td>
                            <td className="py-2.5 px-2 text-right text-slate-300">{s.kaala.toFixed(1)}</td>
                            <td className="py-2.5 px-2 text-right text-slate-300">{s.cheshta.toFixed(1)}</td>
                            <td className="py-2.5 px-2 text-right text-slate-300">{s.naisargika.toFixed(1)}</td>
                            <td className="py-2.5 px-2 text-right text-slate-300">{s.drik.toFixed(1)}</td>
                            <td className="py-2.5 pl-2 text-right text-slate-200">{s.shodashavargaVimsopaka} ({s.shodashavargaAmsa})</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {activeTab === 'ashtakavarga' && result.chart && (
                  <div className="space-y-6">
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-800 text-slate-400">
                            <th className="py-2 pr-3 font-medium">Table</th>
                            {Array.from({ length: 12 }, (_, i) => i + 1).map(h => (
                              <th key={h} className="py-2 px-1.5 text-right font-mono font-medium">L{h}</th>
                            ))}
                            <th className="py-2 pl-2 text-right font-medium">Sum</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
                          {['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn'].map(pl => (
                            <tr key={pl} className="hover:bg-slate-800/30">
                              <td className="py-2 pr-3 font-sans font-medium text-slate-200">BAV {pl}</td>
                              {Array.from({ length: 12 }, (_, i) => {
                                const sIdx = ((result.chart!.ephemeris.lagna.signIndex + i) % 12) + 1;
                                return (
                                  <td key={i} className="py-2 px-1.5 text-right text-slate-300">
                                    {result.chart!.ashtakavarga.bavByPlanet[pl][sIdx]}
                                  </td>
                                );
                              })}
                              <td className="py-2 pl-2 text-right text-amber-300">
                                {result.chart!.ashtakavarga.bavTotals[pl]}
                              </td>
                            </tr>
                          ))}
                          <tr className="bg-slate-950/60 font-semibold">
                            <td className="py-2 pr-3 font-sans text-white">SAV Total</td>
                            {Array.from({ length: 12 }, (_, i) => {
                              const sIdx = ((result.chart!.ephemeris.lagna.signIndex + i) % 12) + 1;
                              const val = result.chart!.ashtakavarga.savBySign[sIdx];
                              return (
                                <td key={i} className={`py-2 px-1.5 text-right ${val >= 28 ? 'text-emerald-400' : val < 25 ? 'text-amber-400' : 'text-slate-200'}`}>
                                  {val}
                                </td>
                              );
                            })}
                            <td className="py-2 pl-2 text-right text-white">{result.chart.ashtakavarga.savTotal}</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    <div>
                      <h4 className="text-xs font-semibold text-white mb-2">Sodhya Pindas (Trikona + Ekadhipatya Reduced)</h4>
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs text-left border-collapse">
                          <thead>
                            <tr className="border-b border-slate-800 text-slate-400">
                              <th className="py-2 pr-3 font-medium">Planet</th>
                              <th className="py-2 px-2 text-right font-medium">Rasi Pinda</th>
                              <th className="py-2 px-2 text-right font-medium">Graha Pinda</th>
                              <th className="py-2 px-2 text-right font-medium">Sodhya Pinda</th>
                              <th className="py-2 pl-2 text-right font-medium">Strength %</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
                            {result.chart.ashtakavarga.sodhyaPindas.map(sp => (
                              <tr key={sp.planet}>
                                <td className="py-2 pr-3 font-sans text-slate-200">{sp.planet}</td>
                                <td className="py-2 px-2 text-right text-slate-300">{sp.rasiPinda}</td>
                                <td className="py-2 px-2 text-right text-slate-300">{sp.grahaPinda}</td>
                                <td className="py-2 px-2 text-right text-amber-300">{sp.sodhyaPinda}</td>
                                <td className="py-2 pl-2 text-right text-slate-200">{sp.pct}%</td>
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
                      <h4 className="text-sm font-semibold text-white">Yogas & Doshas</h4>
                      <div className="space-y-1 text-slate-300">
                        {result.chart.rajaYogas.map((ry, i) => (
                          <div key={i}><span className="text-amber-300 font-medium">{ry.name}:</span> {ry.condition}</div>
                        ))}
                        {result.chart.generalYogas.map((gy, i) => (
                          <div key={i}><span className="text-emerald-400 font-medium">{gy.name}:</span> {gy.condition}</div>
                        ))}
                        {result.chart.doshas.map((d, i) => (
                          <div key={i}><span className="text-red-300 font-medium">{d.name} ({d.status}):</span> {d.reasons.join('; ')}</div>
                        ))}
                      </div>
                    </div>

                    <div className="pt-4 border-t border-slate-800 space-y-2">
                      <h4 className="text-sm font-semibold text-white">Jaimini & Special Lagnas</h4>
                      <div className="font-mono text-slate-300 leading-relaxed">
                        {result.chart.jaiminiKarakas.map(k => `${k.rank}:${k.planet}(${k.degStr}, L${k.hL})`).join(' · ')}
                      </div>
                      <div className="font-mono text-slate-400">
                        Karakamsa: {result.chart.karakamsa.signName} (L{result.chart.karakamsa.hL} / D9 H{result.chart.karakamsa.hD9})
                      </div>
                      <div className="font-mono text-slate-400">
                        Arudhas: {result.chart.arudhas.map(a => `${a.label}=${a.signName}(L${a.hL})`).join(' · ')}
                      </div>
                    </div>

                    <div className="pt-4 border-t border-slate-800 space-y-2">
                      <h4 className="text-sm font-semibold text-white">Mahadasha Timeline Summary</h4>
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs text-left border-collapse">
                          <thead>
                            <tr className="border-b border-slate-800 text-slate-400">
                              <th className="py-1.5 pr-3 font-medium">MD #</th>
                              <th className="py-1.5 pr-3 font-medium">Lord</th>
                              <th className="py-1.5 pr-3 font-medium">Period</th>
                              <th className="py-1.5 text-right font-medium">Days</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
                            {result.chart.dashaTimeline.map(md => (
                              <tr key={md.index}>
                                <td className="py-1.5 pr-3 text-slate-400">#{md.index}</td>
                                <td className="py-1.5 pr-3 font-sans text-white">{md.mdLord}</td>
                                <td className="py-1.5 pr-3 text-slate-300">
                                  {redactBirthBoundary && md.index === 1 ? '[BIRTH_ORIGIN]' : md.startDate} .. {md.endDate}
                                </td>
                                <td className="py-1.5 text-right text-slate-400">{md.totalDays}d</td>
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
