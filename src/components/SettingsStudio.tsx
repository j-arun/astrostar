import React, { useState, useMemo } from 'react';
import {
  Settings,
  ShieldCheck,
  Check,
  Copy,
  Layers,
  Lock,
  Sparkles,
  BookOpen,
  Cpu,
  Info,
  Clock,
  ArrowRight,
  Database,
  CheckCircle2,
  Volume2
} from 'lucide-react';
import {
  AstroPromptVersion,
  VedicHouseContext
} from '../services/llm/types';
import {
  PROMPT_VERSIONS,
  getActivePromptVersion,
  setActivePromptVersion,
  buildVedicPromptV1,
  buildVedicPromptV2,
  buildVedicPromptV3
} from '../services/llm/adapters';
import { samplePersonMaster, sampleNatalPlacements } from '../data/horoscopeData';
import storedPersonsData from '../data/stored_persons.json';
// === [ADDON: NATAL_V1_START] ===
import { ingestedPersonsRegistry } from '../data/apiService';
// === [ADDON: NATAL_V1_END] ===
import { ProfileAuthenticatorSettings } from './ProfileAuthenticatorSettings';
import {
  getOverlayPredictionProvider,
  setOverlayPredictionProvider,
  type OverlayPredictionProvider
} from '../v2/overlaySpeakerService';

interface SettingsStudioProps {
  activePersonId?: string;
  onNavigateToReport?: () => void;
}

export default function SettingsStudio({ activePersonId = '001ME', onNavigateToReport }: SettingsStudioProps) {
  // Current active prompt version loaded from localStorage (default: 'v3')
  const [selectedVersion, setSelectedVersion] = useState<AstroPromptVersion>(() => getActivePromptVersion());
  const [inspectVersion, setInspectVersion] = useState<AstroPromptVersion>(() => getActivePromptVersion());
  const [copied, setCopied] = useState<boolean>(false);
  const [saveBanner, setSaveBanner] = useState<string | null>(null);
  const [overlayProvider, setOverlayProvider] = useState<OverlayPredictionProvider>(() =>
    getOverlayPredictionProvider()
  );

  const handleSelectOverlayProvider = (provider: OverlayPredictionProvider) => {
    setOverlayProvider(provider);
    setOverlayPredictionProvider(provider);
    setSaveBanner(
      `V2 Overlay Prediction (Speaker) switched to ${provider === 'gemini_pro' ? 'Gemini (Default)' : 'Fable'}.`
    );
    setTimeout(() => {
      setSaveBanner(null);
    }, 4000);
  };

  // Ollama Timeout settings from localStorage
  const [ollamaTimeoutEnabled, setOllamaTimeoutEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('astro_ollama_enable_timeout') === 'true';
    } catch {
      return false;
    }
  });

  const [ollamaTimeoutSec, setOllamaTimeoutSec] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('astro_ollama_timeout_seconds');
      return saved ? parseInt(saved, 10) : 300;
    } catch {
      return 300;
    }
  });

  // Switch active prompt version
  const handleSelectVersion = (version: AstroPromptVersion) => {
    setSelectedVersion(version);
    setInspectVersion(version);
    setActivePromptVersion(version);
    setSaveBanner(`Active prompt switched to ${PROMPT_VERSIONS[version].name}. All subsequent LLM inferences will use this version.`);
    setTimeout(() => {
      setSaveBanner(null);
    }, 4000);
  };

  const handleToggleOllamaTimeout = (enabled: boolean) => {
    setOllamaTimeoutEnabled(enabled);
    try {
      localStorage.setItem('astro_ollama_enable_timeout', enabled ? 'true' : 'false');
    } catch {
      // ignore
    }
  };

  const handleUpdateTimeoutSec = (sec: number) => {
    setOllamaTimeoutSec(sec);
    try {
      localStorage.setItem('astro_ollama_timeout_seconds', sec.toString());
    } catch {
      // ignore
    }
  };

  // Context generation to preview unified prompts using the active person's real D1 + D9
  const previewContext: VedicHouseContext = useMemo(() => {
    // === [ADDON: NATAL_V1_START] ===
    const rawPerson =
      (ingestedPersonsRegistry as any)[activePersonId] ||
      (storedPersonsData as any)[activePersonId] ||
      (storedPersonsData as any)['001ME'];
    // === [ADDON: NATAL_V1_END] ===
    const profile = rawPerson?.profile || samplePersonMaster;
    const allPlacements: any[] = rawPerson?.placements || sampleNatalPlacements;
    const d1 = rawPerson?.d1_placements || allPlacements.filter((p: any) => !p.chart_type || p.chart_type === 'D1');
    const d9 = rawPerson?.d9_placements || allPlacements.filter((p: any) => p.chart_type === 'D9');

    return {
      houseNumber: 10,
      rashiIndex: 5,
      rashiName: 'Simham',
      isLagna: false,
      activationScore: 0.92,
      isEventActive: true,
      matchedRules: [
        {
          ruleId: 'PARASHARA_RULE_10_TRANSIT',
          ruleName: '10th House Karma & Career Activation',
          weight: 0.92,
          reason: 'Double transit sanction of Saturn & Jupiter energizes 10th house executive sphere.'
        }
      ],
      natalOccupants: [
        {
          body_name: 'Sun',
          degree_sputa: '14°28\'',
          nakshatra_name: 'Purva Phalguni (P1)'
        }
      ],
      transitOccupants: [],
      allTransitPlacements: [
        {
          graha_key: 'Jupiter',
          transit_rashi_index: 4,
          transit_rashi_name: 'Cancer',
          house_from_lagna: 9,
          house_from_moon: 9,
          degree_sputa: '08°14\'',
          nakshatra_name: 'Pushya',
          pada: 2,
          is_retrograde: false,
          motion_type: 'Normal',
          sav_points: 32
        },
        {
          graha_key: 'Saturn',
          transit_rashi_index: 12,
          transit_rashi_name: 'Pisces',
          house_from_lagna: 5,
          house_from_moon: 5,
          degree_sputa: '24°50\'',
          nakshatra_name: 'Revati',
          pada: 3,
          is_retrograde: true,
          motion_type: 'Vakra',
          motion_description: 'Unconventional karmic settling',
          sav_points: 29
        },
        {
          graha_key: 'Mars',
          transit_rashi_index: 4,
          transit_rashi_name: 'Cancer',
          house_from_lagna: 9,
          house_from_moon: 9,
          degree_sputa: '12°04\'',
          nakshatra_name: 'Pushya',
          pada: 3,
          is_retrograde: false,
          motion_type: 'Normal',
          sav_points: 27
        }
      ],
      natalLagnaSignName: profile.birth_lagna || 'Scorpio',
      natalMoonSignName: profile.birth_rashi || 'Scorpio',
      activeDasha: {
        mahadasha: 'Jupiter',
        antardasha: 'Saturn',
        pratyantardasha: 'Mercury',
        startDate: '2026-10-01',
        endDate: '2027-02-15'
      },
      selectedMonth: 9,
      selectedYear: 2026,
      userQuery: 'Provide an astrological timing and executive career evaluation for October 2026.',
      flattenedNatalD1: d1.map((p: any) => ({
        body_name: p.body_name,
        rashi_name: p.rashi_name,
        degree_sputa: p.degree_sputa,
        nakshatra_name: p.nakshatra_name,
        pada: p.pada,
        house_number: p.house_number,
        is_retrograde: p.is_retrograde
      })),
      flattenedNatalD9: d9.map((p: any) => ({
        body_name: p.body_name,
        rashi_name: p.rashi_name,
        degree_sputa: p.degree_sputa,
        house_number: p.house_number,
        is_retrograde: p.is_retrograde
      })),
      natalJanmaStar: {
        nakshatra_name: profile.birth_star || 'Anuradha',
        pada: profile.birth_star_pada || 2,
        rashi_name: profile.birth_rashi || 'Scorpio',
        rashi_index: 8
      },
      dashaDeliveryReport: {
        overallIndex: 0.88,
        status: 'High Karmic Fruition Window',
        mdScore: 0.90,
        mdDignity: 'Exalted / Strong Kendra Lord',
        adScore: 0.85,
        adDignity: 'Vakra Karmic Arbitrator',
        pdScore: 0.82,
        pdDignity: 'Direct Commercial Scribe'
      }
    };
  }, [activePersonId]);

  // Read-only prompt text rendered dynamically
  const renderedPromptText = useMemo(() => {
    if (inspectVersion === 'v1') {
      return buildVedicPromptV1(previewContext, 'LLM Provider Engine');
    }
    if (inspectVersion === 'v2') {
      return buildVedicPromptV2(previewContext, 'LLM Provider Engine');
    }
    return buildVedicPromptV3(previewContext, 'LLM Provider Engine');
  }, [inspectVersion, previewContext]);

  const handleCopyPrompt = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(renderedPromptText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const lineCount = useMemo(() => renderedPromptText.split('\n').length, [renderedPromptText]);
  const charCount = useMemo(() => renderedPromptText.length, [renderedPromptText]);

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-16">
      {/* Top Banner / Breadcrumb */}
      <div className="glass-panel rounded-2xl overflow-hidden">
        <div className="glass-header-slab p-5 sm:p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl glass-control text-amber-600 dark:text-amber-400">
              <Settings className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight flex items-center gap-2 flex-wrap">
                System &amp; Prompt Engine Settings
                <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-amber-500/15 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-500/30">
                  Active: {PROMPT_VERSIONS[selectedVersion].shortTitle}
                </span>
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                Manage prompt architecture versions, Vedic reasoning stances, and inference parameters.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-mono text-slate-700 dark:text-slate-300 glass-control px-3 py-1.5 rounded-lg flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>Classical Parashara Compliant</span>
            </span>
          </div>
        </div>

        {saveBanner && (
          <div className="m-4 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-800 dark:text-emerald-300 text-xs flex items-center gap-2 animate-fade-in">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>{saveBanner}</span>
          </div>
        )}
      </div>

      {/* PROFILE SECURITY: MICROSOFT AUTHENTICATOR & RECOVERY PASSPHRASE */}
      <ProfileAuthenticatorSettings activePersonId={activePersonId} />

      {/* V2 OVERLAY PREDICTION ENGINE (SPEAKER) */}
      <div className="glass-panel rounded-2xl overflow-hidden">
        <div className="glass-header-slab p-5 sm:p-6 flex items-start justify-between flex-wrap gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Volume2 className="w-5 h-5 text-sky-600 dark:text-sky-400" />
              <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                Overlay Prediction Engine (V2 Speaker)
              </h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 max-w-3xl">
              Choose which AI engine delivers the spoken readout and bubble verdict when you tap the speaker icon on a V2 MD/AD/PD overlay card. Defaults to Gemini.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleSelectOverlayProvider('gemini_pro')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer flex items-center gap-1.5 ${
                overlayProvider === 'gemini_pro'
                  ? 'bg-sky-500 text-white border-sky-400 shadow-sm ring-1 ring-sky-300/60'
                  : 'glass-control text-slate-700 dark:text-slate-200 border-transparent hover:border-sky-400/50'
              }`}
            >
              {overlayProvider === 'gemini_pro' && <Check className="w-3.5 h-3.5 stroke-[3]" />}
              <span>Gemini (Default)</span>
            </button>

            <button
              type="button"
              onClick={() => handleSelectOverlayProvider('claude_fable')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer flex items-center gap-1.5 ${
                overlayProvider === 'claude_fable'
                  ? 'bg-purple-500 text-white border-purple-400 shadow-sm ring-1 ring-purple-300/60'
                  : 'glass-control text-slate-700 dark:text-slate-200 border-transparent hover:border-purple-400/50'
              }`}
            >
              {overlayProvider === 'claude_fable' && <Check className="w-3.5 h-3.5 stroke-[3]" />}
              <span>Fable</span>
            </button>
          </div>
        </div>
      </div>

      {/* SECTION 1: PROMPT VERSION SELECTOR */}
      <div className="glass-panel rounded-2xl overflow-hidden">
        <div className="glass-header-slab p-5 sm:p-6 flex items-start justify-between flex-wrap gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-amber-600 dark:text-amber-400" />
              <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                Vedic Prompt Architecture &amp; Versioning
              </h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 max-w-3xl">
              Choose the astrological reasoning prompt format dispatched to all reasoning engines (Gemini, Claude, local Ollama Qwen).
              The selected version governs all monthly forecasts, Dasha narratives, and audio scripts.
            </p>
          </div>

          <div className="text-right">
            <div className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 font-bold">Currently Active</div>
            <div className="text-sm font-bold text-amber-700 dark:text-amber-400 font-mono">
              {PROMPT_VERSIONS[selectedVersion].name}
            </div>
          </div>
        </div>

        {/* Version Selection Cards */}
        <div className="p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Version 3 Card (Default & Recommended) */}
          <div
            onClick={() => handleSelectVersion('v3')}
            className={`rounded-2xl p-5 border-2 transition-all cursor-pointer relative ${
              selectedVersion === 'v3'
                ? 'glass-subpanel border-amber-500 shadow-lg shadow-amber-500/15 ring-1 ring-amber-400/40'
                : 'glass-subpanel border-transparent hover:border-amber-500/40'
            }`}
          >
            {selectedVersion === 'v3' && (
              <div className="absolute top-4 right-4 flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500 text-slate-950 font-bold text-[11px] shadow-sm">
                <Check className="w-3.5 h-3.5 stroke-[3]" />
                <span>Active Default</span>
              </div>
            )}

            <div className="space-y-3.5">
              <div className="flex items-center gap-2 flex-wrap pr-24">
                <span className="text-base font-extrabold text-slate-900 dark:text-white">
                  Prompt v3 (Dual-Fold Lagna + Moon)
                </span>
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/15 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-500/30">
                  Recommended
                </span>
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30">
                  Tag: V3
                </span>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <span className="text-amber-700 dark:text-amber-400 font-bold">Astrological Stance: </span>
                  {PROMPT_VERSIONS.v3.astrologicalStance}
                </div>
                <div className="glass-control rounded-xl p-3 text-xs text-slate-700 dark:text-slate-300 leading-relaxed font-sans">
                  <span className="font-bold text-amber-800 dark:text-amber-300 block mb-1">Refinement Remark:</span>
                  {PROMPT_VERSIONS.v3.refinementRemark}
                </div>
              </div>

              <div className="space-y-1.5 pt-1">
                <div className="text-[11px] font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
                  Dual-Fold Rules Enforced:
                </div>
                <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-300">
                  {PROMPT_VERSIONS.v3.keyPrinciples.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="text-emerald-600 dark:text-emerald-400 font-bold">✓</span>
                      <span className="leading-tight">{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleSelectVersion('v3');
                  }}
                  className={`w-full py-2 px-4 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap ${
                    selectedVersion === 'v3'
                      ? 'glass-btn-primary text-slate-950'
                      : 'glass-control hover:brightness-105 text-slate-900 dark:text-white'
                  }`}
                >
                  {selectedVersion === 'v3' ? (
                    <>
                      <Check className="w-4 h-4 stroke-[2.5]" />
                      <span>Active Engine Prompt</span>
                    </>
                  ) : (
                    <span>Switch to Prompt v3 (Dual-Fold)</span>
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Version 2 Card */}
          <div
            onClick={() => handleSelectVersion('v2')}
            className={`rounded-2xl p-5 border-2 transition-all cursor-pointer relative ${
              selectedVersion === 'v2'
                ? 'glass-subpanel border-amber-500 shadow-lg shadow-amber-500/15 ring-1 ring-amber-400/40'
                : 'glass-subpanel border-transparent hover:border-amber-500/40'
            }`}
          >
            {selectedVersion === 'v2' && (
              <div className="absolute top-4 right-4 flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500 text-slate-950 font-bold text-[11px] shadow-sm">
                <Check className="w-3.5 h-3.5 stroke-[3]" />
                <span>Active</span>
              </div>
            )}

            <div className="space-y-3.5">
              <div className="flex items-center gap-2 flex-wrap pr-24">
                <span className="text-base font-extrabold text-slate-900 dark:text-white">
                  Prompt v2 (Moon-Only Gochara)
                </span>
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-cyan-500/15 text-cyan-800 dark:text-cyan-300 border border-cyan-500/30">
                  Pure Moon Gochara
                </span>
                <span className="px-2 py-0.5 rounded text-[10px] font-bold glass-control text-slate-700 dark:text-slate-300">
                  Tag: V2
                </span>
              </div>

              {/* Astrological Stance & Refinement Remark */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <span className="text-amber-700 dark:text-amber-400 font-bold">Astrological Stance: </span>
                  {PROMPT_VERSIONS.v2.astrologicalStance}
                </div>
                <div className="glass-control rounded-xl p-3 text-xs text-slate-700 dark:text-slate-300 leading-relaxed font-sans">
                  <span className="font-bold text-amber-800 dark:text-amber-300 block mb-1">Refinement Remark:</span>
                  {PROMPT_VERSIONS.v2.refinementRemark}
                </div>
              </div>

              {/* Key Principles List */}
              <div className="space-y-1.5 pt-1">
                <div className="text-[11px] font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
                  Core Parashara Rules Enforced:
                </div>
                <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-300">
                  {PROMPT_VERSIONS.v2.keyPrinciples.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="text-emerald-600 dark:text-emerald-400 font-bold">✓</span>
                      <span className="leading-tight">{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Selection button */}
              <div className="pt-2">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleSelectVersion('v2');
                  }}
                  className={`w-full py-2 px-4 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap ${
                    selectedVersion === 'v2'
                      ? 'glass-btn-primary text-slate-950'
                      : 'glass-control hover:brightness-105 text-slate-900 dark:text-white'
                  }`}
                >
                  {selectedVersion === 'v2' ? (
                    <>
                      <Check className="w-4 h-4 stroke-[2.5]" />
                      <span>Active Engine Prompt</span>
                    </>
                  ) : (
                    <span>Switch to Prompt v2 (Moon-Only)</span>
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Version 1 Card (Legacy Hybrid - Deprecated) */}
          <div
            onClick={() => handleSelectVersion('v1')}
            className={`rounded-2xl p-5 border-2 transition-all cursor-pointer relative ${
              selectedVersion === 'v1'
                ? 'glass-subpanel border-amber-500 shadow-lg shadow-amber-500/15 ring-1 ring-amber-400/40'
                : 'glass-subpanel border-transparent hover:border-amber-500/40 opacity-95'
            }`}
          >
            {selectedVersion === 'v1' ? (
              <div className="absolute top-4 right-4 flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500 text-slate-950 font-bold text-[11px] shadow-sm">
                <Check className="w-3.5 h-3.5 stroke-[3]" />
                <span>Active</span>
              </div>
            ) : (
              <div className="absolute top-4 right-4 flex items-center gap-1 px-2 py-0.5 rounded-full glass-control text-slate-600 dark:text-slate-400 font-medium text-[10px]">
                <span>Deprecated</span>
              </div>
            )}

            <div className="space-y-3.5">
              <div className="flex items-center gap-2 flex-wrap pr-20">
                <span className="text-base font-extrabold text-slate-900 dark:text-white">
                  Prompt v1 (Legacy Hybrid)
                </span>
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-500/15 text-rose-700 dark:text-rose-400 border border-rose-500/30">
                  Legacy / Westernized
                </span>
              </div>

              {/* Astrological Stance & Refinement Remark */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <span className="text-slate-600 dark:text-slate-400 font-bold">Astrological Stance: </span>
                  {PROMPT_VERSIONS.v1.astrologicalStance}
                </div>
                <div className="glass-control rounded-xl p-3 text-xs text-slate-700 dark:text-slate-300 leading-relaxed font-sans">
                  <span className="font-bold text-rose-700 dark:text-rose-300 block mb-1">Refinement Remark:</span>
                  {PROMPT_VERSIONS.v1.refinementRemark}
                </div>
              </div>

              {/* Key Principles / Limitations */}
              <div className="space-y-1.5 pt-1">
                <div className="text-[11px] font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
                  Legacy Architecture Characteristics:
                </div>
                <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
                  {PROMPT_VERSIONS.v1.keyPrinciples.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="text-slate-500 font-bold">•</span>
                      <span className="leading-tight">{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Selection button */}
              <div className="pt-2">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleSelectVersion('v1');
                  }}
                  className={`w-full py-2 px-4 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap ${
                    selectedVersion === 'v1'
                      ? 'glass-btn-primary text-slate-950'
                      : 'glass-control hover:brightness-105 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {selectedVersion === 'v1' ? (
                    <>
                      <Check className="w-4 h-4 stroke-[2.5]" />
                      <span>Active Engine Prompt (Legacy)</span>
                    </>
                  ) : (
                    <span>Switch to Prompt v1 (Rollback / Compare)</span>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* SECTION 2: READ-ONLY PROMPT STRUCTURE PREVIEW PANE */}
      <div className="glass-panel rounded-2xl overflow-hidden">
        {/* Header with Read-Only Lock & Version Switcher Tabs */}
        <div className="glass-header-slab p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl glass-control text-amber-600 dark:text-amber-400">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h4 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  Read-Only Prompt Template Inspector
                </h4>
                <span className="px-2 py-0.5 rounded text-[10px] font-bold glass-control text-slate-700 dark:text-slate-300 flex items-center gap-1">
                  <Lock className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                  <span>Protected Read-Only</span>
                </span>
                {inspectVersion === selectedVersion && (
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-500/30">
                    Currently Dispatched
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                Exact formatted payload structure dispatched to LLMs (Previewing Native ID: {activePersonId}).
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Version preview switcher tabs */}
            <div className="glass-segmented flex items-center rounded-xl p-1">
              <button
                onClick={() => setInspectVersion('v3')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                  inspectVersion === 'v3'
                    ? 'glass-btn-primary text-slate-950'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span>v3 (Dual-Fold)</span>
                {selectedVersion === 'v3' && <span className="w-1.5 h-1.5 rounded-full bg-slate-950 dark:bg-amber-300" />}
              </button>
              <button
                onClick={() => setInspectVersion('v2')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                  inspectVersion === 'v2'
                    ? 'glass-btn-primary text-slate-950'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span>v2 (Moon-Only)</span>
                {selectedVersion === 'v2' && <span className="w-1.5 h-1.5 rounded-full bg-slate-950 dark:bg-amber-300" />}
              </button>
              <button
                onClick={() => setInspectVersion('v1')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                  inspectVersion === 'v1'
                    ? 'glass-btn-primary text-slate-950'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span>v1 (Legacy)</span>
                {selectedVersion === 'v1' && <span className="w-1.5 h-1.5 rounded-full bg-slate-950 dark:bg-amber-300" />}
              </button>
            </div>

            {/* Copy Button */}
            <button
              onClick={handleCopyPrompt}
              className="glass-control flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-slate-800 dark:text-slate-100 text-xs font-semibold hover:brightness-105 transition cursor-pointer whitespace-nowrap shrink-0"
              title="Copy prompt text to clipboard"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span className="text-emerald-700 dark:text-emerald-300">Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  <span>Copy Prompt</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Read-Only Notice Bar */}
        <div className="px-5 py-2.5 bg-amber-500/10 border-b border-amber-500/20 text-xs text-amber-900 dark:text-amber-300 flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <Info className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>
              <strong>Note:</strong> Prompt editing is disabled in this settings console. System prompts follow strict canonical scripture formulas.
            </span>
          </div>
          <div className="flex items-center gap-4 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
            <span>{lineCount} lines</span>
            <span>{charCount.toLocaleString()} chars</span>
          </div>
        </div>

        {/* Read-Only Code Block / Pane */}
        <div className="relative glass-subpanel p-4 sm:p-6 overflow-x-auto max-h-[520px] overflow-y-auto font-mono text-xs text-slate-800 dark:text-slate-200 leading-relaxed border-b border-slate-300/60 dark:border-white/10 select-text">
          <pre className="whitespace-pre-wrap font-mono break-words">
            {renderedPromptText}
          </pre>
        </div>

        {/* Bottom Inspector Footer */}
        <div className="p-4 flex items-center justify-between flex-wrap gap-3 text-xs text-slate-600 dark:text-slate-300">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500 dark:bg-emerald-400 animate-pulse" />
            <span>Ready for dispatch via Gemini 2.5 Flash, Claude Sonnet 5.5, or Local Ollama Qwen.</span>
          </div>
          {onNavigateToReport && (
            <button
              onClick={onNavigateToReport}
              className="flex items-center gap-1.5 text-amber-700 dark:text-amber-400 hover:text-amber-800 dark:hover:text-amber-300 font-bold transition cursor-pointer"
            >
              <span>Test in Prediction Studio</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* SECTION 3: ARCHITECTURAL DIFFERENCE MATRIX */}
      <div className="glass-panel rounded-2xl overflow-hidden">
        <div className="glass-header-slab p-5 sm:p-6 space-y-1">
          <div className="flex items-center gap-2">
            <Layers className="w-5 h-5 text-amber-600 dark:text-amber-400" />
            <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
              Architectural Refinement Matrix: v1 vs v2 vs v3
            </h3>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Comparison of how transit events, Lagna D1 house strength, Moon mental synthesis, and compact payload tags operate across prompt versions.
          </p>
        </div>

        <div className="p-5 sm:p-6">
          <div className="glass-table-wrap overflow-x-auto rounded-xl">
            <table className="w-full text-left text-xs text-slate-700 dark:text-slate-300 border-collapse">
              <thead className="glass-thead text-slate-700 dark:text-slate-300 uppercase tracking-wider font-semibold">
                <tr>
                  <th className="py-3 px-4">Dimension</th>
                  <th className="py-3 px-4 text-rose-700 dark:text-rose-400">Prompt v1 (Legacy Hybrid)</th>
                  <th className="py-3 px-4 text-cyan-700 dark:text-cyan-400">Prompt v2 (Moon-Only)</th>
                  <th className="py-3 px-4 text-emerald-700 dark:text-emerald-400">Prompt v3 (Dual-Fold)</th>
                </tr>
              </thead>
              <tbody className="glass-tbody font-sans">
                <tr>
                  <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">Transit Reference Frame</td>
                  <td className="py-3 px-4 text-slate-600 dark:text-slate-400">
                    Mixed Lagna and Moon houses without clear event vs psychological distinction.
                  </td>
                  <td className="py-3 px-4 text-cyan-800 dark:text-cyan-300">
                    Strictly Janma Rashi (Moon Sign). Zero Lagna transit calculation.
                  </td>
                  <td className="py-3 px-4 text-emerald-800 dark:text-emerald-300 font-semibold">
                    Dual-Fold: BOTH Lagna (L#) and Janma Rashi Moon (M#) evaluated simultaneously.
                  </td>
                </tr>
                <tr>
                  <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">Lived Event vs Mental Synthesis</td>
                  <td className="py-3 px-4 text-slate-600 dark:text-slate-400">
                    Conflated real-world house effects with internal reaction.
                  </td>
                  <td className="py-3 px-4 text-cyan-800 dark:text-cyan-300">
                    Moon-centric timing only; forbade estimating Lagna D1 house strength from transits.
                  </td>
                  <td className="py-3 px-4 text-emerald-800 dark:text-emerald-300 font-semibold">
                    Lagna (L#) gives objective lived event &amp; modulates D1 house strength; Moon (M#) gives mental synthesis &amp; feeling (e.g. Saturn Pisces = L4 event felt via M5 mind).
                  </td>
                </tr>
                <tr>
                  <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">Payload Jargon &amp; Compactness</td>
                  <td className="py-3 px-4 text-slate-600 dark:text-slate-400">
                    Verbose headers &amp; explicit internal version banner inside prompt text.
                  </td>
                  <td className="py-3 px-4 text-cyan-800 dark:text-cyan-300">
                    Compact pipe/line payload with Moon Gochara focus.
                  </td>
                  <td className="py-3 px-4 text-emerald-800 dark:text-emerald-300 font-semibold">
                    Compacted D1/D9/Gochara + manifestation superset with ZERO internal version names or decorative text sent to LLMs.
                  </td>
                </tr>
                <tr>
                  <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">Response Differentiator Tag</td>
                  <td className="py-3 px-4 font-mono text-rose-700 dark:text-rose-300">V1</td>
                  <td className="py-3 px-4 font-mono text-cyan-700 dark:text-cyan-300">V2</td>
                  <td className="py-3 px-4 font-mono text-emerald-700 dark:text-emerald-300 font-bold">V3</td>
                </tr>
                <tr>
                  <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">System Status</td>
                  <td className="py-3 px-4">
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-500/15 text-rose-700 dark:text-rose-400 border border-rose-500/30">
                      Deprecated (Benchmarking Only)
                    </span>
                  </td>
                  <td className="py-3 px-4">
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-cyan-500/15 text-cyan-800 dark:text-cyan-300 border border-cyan-500/30">
                      Available (Comparison)
                    </span>
                  </td>
                  <td className="py-3 px-4">
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-500/30">
                      Active System Default
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* SECTION 4: LOCAL & CLOUD LLM ENGINE INFERENCE PREFERENCES */}
      <div className="glass-panel rounded-2xl overflow-hidden">
        <div className="glass-header-slab p-5 sm:p-6 space-y-1">
          <div className="flex items-center gap-2">
            <Cpu className="w-5 h-5 text-amber-600 dark:text-amber-400" />
            <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
              Reasoning Engine Runtime &amp; Timeout Controls
            </h3>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Configure how local on-premise models (Ollama) and cloud APIs execute background synthesis without artificial time constraints.
          </p>
        </div>

        <div className="p-5 sm:p-6 grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Timeout Card */}
          <div className="glass-subpanel p-4 rounded-xl space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <span>Ollama Execution Timeout Constraint</span>
              </span>
              <button
                type="button"
                onClick={() => handleToggleOllamaTimeout(!ollamaTimeoutEnabled)}
                className={`relative inline-flex h-5 w-10 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                  ollamaTimeoutEnabled ? 'bg-rose-500' : 'bg-emerald-500'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                    ollamaTimeoutEnabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
              {ollamaTimeoutEnabled ? (
                <span className="text-amber-800 dark:text-amber-300">
                  Enforcing timeout constraint at {ollamaTimeoutSec} seconds. If the model takes longer, it reverts to analytical Parashara synthesis.
                </span>
              ) : (
                <span className="text-emerald-700 dark:text-emerald-300 font-semibold">
                  ⚡ Full Throttle / No Timeout Constraint (Recommended): Local models run fully to completion in the background without being cut short.
                </span>
              )}
            </p>

            {ollamaTimeoutEnabled && (
              <div className="pt-2 flex items-center gap-2">
                <span className="text-xs text-slate-600 dark:text-slate-400">Timeout limit:</span>
                <input
                  type="number"
                  min="30"
                  max="1200"
                  value={ollamaTimeoutSec}
                  onChange={(e) => handleUpdateTimeoutSec(parseInt(e.target.value, 10) || 300)}
                  className="glass-control rounded-lg px-2 py-1 text-xs text-amber-800 dark:text-amber-300 font-mono tabular-nums w-24 focus:outline-none"
                />
                <span className="text-xs text-slate-500 dark:text-slate-400">seconds</span>
              </div>
            )}
          </div>

          {/* Database Narrative Persistence Card */}
          <div className="glass-subpanel p-4 rounded-xl space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Database className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <span>Database Narrative Caching</span>
              </span>
              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30">
                Automatic Persistent
              </span>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
              Generated narratives (Dasha AD narratives and monthly synthesis) are persisted into the database.
              Once generated, they load directly from the DB on subsequent visits without re-incurring inference overhead.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
