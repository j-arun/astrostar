import React, { useEffect, useRef } from 'react';
import {
  Clock,
  Compass,
  Lock,
  LockOpen,
  Pause,
  Send,
  Settings,
  Sparkles,
  X
} from 'lucide-react';
import type { GeneralQuestionProviderId, QuestioningMode } from '../services/generalQuestionMeshService';

interface V2AskQuestionBubbleModalProps {
  isOpen: boolean;
  questionDraft: string;
  questionMode: QuestioningMode;
  providerId: GeneralQuestionProviderId;
  isProtected: boolean;
  vaultEnabled: boolean;
  errorMessage?: string | null;
  onChangeDraft: (val: string) => void;
  onChangeMode: (mode: QuestioningMode) => void;
  onChangeProvider: (prov: GeneralQuestionProviderId) => void;
  onToggleProtected: () => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  onNavigateToSettings?: () => void;
}

export const V2AskQuestionBubbleModal: React.FC<V2AskQuestionBubbleModalProps> = ({
  isOpen,
  questionDraft,
  questionMode,
  providerId,
  isProtected,
  vaultEnabled,
  errorMessage,
  onChangeDraft,
  onChangeMode,
  onChangeProvider,
  onToggleProtected,
  onClose,
  onSubmit,
  onNavigateToSettings
}) => {
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const t = setTimeout(() => inputRef.current?.focus(), 60);
    return () => clearTimeout(t);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isGemini = providerId === 'gemini_pro';
  const providerLabel = isGemini ? 'Gemini' : 'Fable';
  const cannotSubmitProtected = isProtected && !vaultEnabled;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-[#050914]/75 backdrop-blur-md animate-in fade-in duration-200"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="v2-ask-bubble-heading"
    >
      <form
        onSubmit={onSubmit}
        onClick={e => e.stopPropagation()}
        className="relative w-full max-w-[600px] rounded-[28px] border border-white/18 bg-gradient-to-br from-[#1d2842]/80 via-[#121a30]/82 to-[#0e1526]/86 backdrop-blur-2xl shadow-[0_32px_90px_-16px_rgba(2,6,23,0.9),inset_0_1px_0_rgba(255,255,255,0.16)] overflow-hidden p-6 sm:p-7 space-y-5"
      >
        {/* Subtle ambient watermark glow behind the bubble */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute left-1/2 top-[58%] -translate-x-1/2 -translate-y-1/2 w-60 h-60 rounded-full blur-3xl opacity-30 transition-colors duration-500 ${
            isGemini
              ? 'bg-sky-400/50'
              : 'bg-purple-400/55'
          }`}
        />

        {/* Subtle geometric center emblem watermark */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-[58%] -translate-x-1/2 -translate-y-1/2 opacity-[0.09]"
        >
          {isProtected ? (
            <Lock className="w-48 h-48 text-emerald-300" />
          ) : questionMode === 'contextual' ? (
            <Clock className="w-48 h-48 text-amber-300" />
          ) : (
            <Sparkles className="w-48 h-48 text-sky-300" />
          )}
        </div>

        {/* Top Bar: Icon + System/Model label + Lock Toggle + Close */}
        <div className="relative z-10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={`w-8 h-8 rounded-full flex items-center justify-center border shrink-0 transition-colors ${
                isGemini
                  ? 'bg-sky-500/20 border-sky-400/40 text-sky-300'
                  : 'bg-purple-500/20 border-purple-400/40 text-purple-300'
              }`}
            >
              {questionMode === 'contextual' ? (
                <Clock className="w-3.5 h-3.5" />
              ) : (
                <Compass className="w-3.5 h-3.5" />
              )}
            </span>
            <div className="flex items-center gap-1.5 text-sm font-semibold tracking-wide truncate">
              <span className={isGemini ? 'text-sky-300' : 'text-purple-300'}>
                Parashara
              </span>
              <span className="text-slate-500">·</span>
              <span className="text-sky-100">{providerLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Normal (Open Padlock) vs Protected (Closed Padlock) Toggle */}
            <button
              type="button"
              onClick={onToggleProtected}
              title={
                isProtected
                  ? 'Protected Question (encrypted with Authenticator). Click to switch to Normal.'
                  : 'Normal Question. Click to protect with Authenticator encryption.'
              }
              aria-pressed={isProtected}
              className={`h-9 px-3 rounded-full border flex items-center gap-1.5 text-xs font-semibold transition cursor-pointer ${
                isProtected
                  ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200 shadow-[0_0_16px_rgba(16,185,129,0.28)]'
                  : 'bg-white/[0.06] border-white/15 text-slate-200 hover:bg-white/[0.12]'
              }`}
            >
              {isProtected ? (
                <>
                  <Lock className="w-3.5 h-3.5 text-emerald-300" />
                  <span>Protected</span>
                </>
              ) : (
                <>
                  <LockOpen className="w-3.5 h-3.5 text-slate-300" />
                  <span>Normal</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close question bubble"
              className="w-9 h-9 rounded-full border border-white/18 bg-white/[0.06] hover:bg-white/[0.14] text-slate-200 flex items-center justify-center transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Toggle Row Above Input: General vs Contextual + Gemini vs Fable (Parashara Only) */}
        <div className="relative z-10 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            {/* General vs Contextual Toggle */}
            <div className="inline-flex items-center p-1 rounded-xl bg-[#070d1c]/75 border border-white/12">
              <button
                type="button"
                onClick={() => onChangeMode('general')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                  questionMode === 'general'
                    ? 'bg-sky-500/25 text-sky-100 border border-sky-400/50 shadow-sm'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                <Compass className="w-3.5 h-3.5" />
                <span>General</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeMode('contextual')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                  questionMode === 'contextual'
                    ? 'bg-amber-500/25 text-amber-100 border border-amber-400/50 shadow-sm'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>Contextual</span>
              </button>
            </div>

            {/* Gemini vs Fable Toggle (Default: Gemini, Always Parashara) */}
            <div className="inline-flex items-center p-1 rounded-xl bg-[#070d1c]/75 border border-white/12">
              <button
                type="button"
                onClick={() => onChangeProvider('gemini_pro')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                  isGemini
                    ? 'bg-sky-500/85 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Sparkles className="w-3 h-3" />
                <span>Gemini</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeProvider('claude_fable')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                  !isGemini
                    ? 'bg-purple-500/85 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Compass className="w-3 h-3" />
                <span>Fable</span>
              </button>
            </div>
          </div>

          {/* Crisp Two-Liner Explainer for General vs Contextual */}
          <div className="rounded-xl border border-white/10 bg-[#070e1f]/60 px-3.5 py-2.5 space-y-1 text-[11.5px] leading-snug">
            <p className={questionMode === 'general' ? 'text-sky-100' : 'text-slate-400'}>
              <span className="font-bold text-sky-300">General:</span> Checks lifetime Dasha-Bhukti promise first (no transits), then validates key windows with real sky transits.
            </p>
            <p className={questionMode === 'contextual' ? 'text-amber-100' : 'text-slate-400'}>
              <span className="font-bold text-amber-300">Contextual:</span> Checks the next 2 years from today across active Dasha + 8 transiting planets (no Moon) for a Yes/No score.
            </p>
          </div>
        </div>

        {/* Heading & Glass Textarea */}
        <div className="relative z-10 space-y-3">
          <h3
            id="v2-ask-bubble-heading"
            className="text-xl sm:text-2xl font-bold text-white tracking-tight"
          >
            What&apos;s on your mind?
          </h3>

          <textarea
            ref={inputRef}
            rows={4}
            value={questionDraft}
            onChange={e => onChangeDraft(e.target.value)}
            onKeyDown={e => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && questionDraft.trim() && !cannotSubmitProtected) {
                e.preventDefault();
                onSubmit(e as unknown as React.FormEvent);
              }
            }}
            placeholder={
              questionMode === 'contextual'
                ? 'Ask your 2-year contextual question...'
                : 'Ask your lifetime Parashara question...'
            }
            className="w-full rounded-2xl border border-sky-400/55 bg-[#060c1d]/82 px-4 py-3.5 text-sm sm:text-[15px] text-white placeholder:text-slate-400/80 focus:outline-none focus:ring-2 focus:ring-sky-400/45 focus:border-sky-300 resize-none leading-relaxed shadow-[inset_0_2px_10px_rgba(2,6,23,0.65)]"
          />
        </div>

        {/* Missing Authenticator warning when Protected is toggled on */}
        {cannotSubmitProtected && (
          <div className="relative z-10 rounded-xl border border-amber-400/40 bg-amber-500/12 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-100">
            <span>Pair Microsoft Authenticator in Settings to save a Protected question.</span>
            {onNavigateToSettings && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onNavigateToSettings();
                }}
                className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[11px] flex items-center gap-1 cursor-pointer"
              >
                <Settings className="w-3 h-3" />
                <span>Settings</span>
              </button>
            )}
          </div>
        )}

        {errorMessage && (
          <div className="relative z-10 rounded-xl border border-rose-400/45 bg-rose-500/15 px-3.5 py-2 text-xs text-rose-100">
            {errorMessage}
          </div>
        )}

        {/* Footer Buttons: Cancel & Glowing Ask Pill */}
        <div className="relative z-10 flex items-center justify-between gap-3 pt-1">
          <span className="text-[11px] text-slate-400 hidden sm:inline">
            Parashara · {isProtected ? 'Encrypted via Authenticator' : 'Open ledger'}
          </span>

          <div className="flex items-center gap-2.5 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-2xl border border-white/15 bg-white/[0.06] hover:bg-white/[0.12] text-slate-100 text-xs sm:text-sm font-semibold transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!questionDraft.trim() || cannotSubmitProtected}
              className="px-5 py-2 rounded-2xl bg-gradient-to-r from-sky-500 to-blue-500 hover:from-sky-400 hover:to-blue-400 text-white text-xs sm:text-sm font-bold flex items-center gap-2 shadow-[0_10px_28px_-6px_rgba(56,189,248,0.65)] transition cursor-pointer active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Ask</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};

interface V2CosmicOrbLoaderProps {
  questionText: string;
  questionMode: QuestioningMode;
  providerId: GeneralQuestionProviderId;
  isProtected: boolean;
  elapsedSeconds: number;
  onCancel: () => void;
}

/**
 * 60fps HTML5 Canvas evolving 3D geodesic wireframe sphere with tilted luminous
 * orbital rings, floating spheres, and twinkling 4-point sparkle stars.
 */
export const V2CosmicOrbLoader: React.FC<V2CosmicOrbLoaderProps> = ({
  questionText,
  questionMode,
  providerId,
  isProtected,
  elapsedSeconds,
  onCancel
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isGemini = providerId === 'gemini_pro';
  const engineLabel = isGemini ? 'GEMINI' : 'FABLE';

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = 460;
    const height = 400;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cx = width / 2;
    const cy = height / 2;
    const radius = 122;

    // Build geodesic-like sphere vertices using Fibonacci lattice + nearest-neighbor wireframe edges
    const numPts = 52;
    const pts: Array<[number, number, number]> = [];
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < numPts; i++) {
      const y = 1 - (i / (numPts - 1)) * 2;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = golden * i;
      pts.push([Math.cos(theta) * r, y, Math.sin(theta) * r]);
    }
    const edges: Array<[number, number]> = [];
    for (let i = 0; i < numPts; i++) {
      for (let j = i + 1; j < numPts; j++) {
        const dx = pts[i][0] - pts[j][0];
        const dy = pts[i][1] - pts[j][1];
        const dz = pts[i][2] - pts[j][2];
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (dist < 0.66) edges.push([i, j]);
      }
    }

    // Orbiting luminous beads & twinkling 4-point stars
    const beads = Array.from({ length: 16 }, (_, i) => ({
      angle: (i / 16) * Math.PI * 2,
      r: 34 + (i % 5) * 18,
      speed: (i % 2 === 0 ? 1 : -1) * (0.28 + (i % 4) * 0.11),
      tilt: (i % 3 - 1) * 0.48,
      size: 2.2 + (i % 4) * 2.1,
      phase: i * 1.1
    }));

    const stars = Array.from({ length: 14 }, (_, i) => ({
      x: Math.cos(i * 2.399) * (24 + (i % 5) * 19),
      y: Math.sin(i * 2.399) * (20 + (i % 4) * 20),
      size: 4 + (i % 3) * 3.8,
      speed: 1.6 + (i % 4) * 0.55,
      phase: i * 0.9
    }));

    const primaryRgb = isGemini ? '170, 224, 255' : '216, 180, 254';
    const coreRgb = isGemini ? '96, 165, 250' : '168, 85, 247';
    const ringRgb = isGemini ? '186, 230, 253' : '221, 214, 254';

    const rotate = (x: number, y: number, z: number, ax: number, ay: number) => {
      // rotate Y
      const cy1 = Math.cos(ay);
      const sy1 = Math.sin(ay);
      const x1 = x * cy1 + z * sy1;
      const z1 = -x * sy1 + z * cy1;
      // rotate X
      const cx1 = Math.cos(ax);
      const sx1 = Math.sin(ax);
      const y2 = y * cx1 - z1 * sx1;
      const z2 = y * sx1 + z1 * cx1;
      return [x1, y2, z2] as const;
    };

    const drawSparkle = (x: number, y: number, s: number, alpha: number) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = `rgba(255, 255, 255, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(0, -s);
      ctx.quadraticCurveTo(0, 0, s, 0);
      ctx.quadraticCurveTo(0, 0, 0, s);
      ctx.quadraticCurveTo(0, 0, -s, 0);
      ctx.quadraticCurveTo(0, 0, 0, -s);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    let rafId = 0;
    const start = performance.now();

    const render = (now: number) => {
      const t = (now - start) / 1000;
      ctx.clearRect(0, 0, width, height);

      // Soft outer halo & translucent sphere body
      const halo = ctx.createRadialGradient(cx, cy, 12, cx, cy, radius * 1.35);
      halo.addColorStop(0, `rgba(${coreRgb}, 0.42)`);
      halo.addColorStop(0.55, `rgba(${coreRgb}, 0.16)`);
      halo.addColorStop(1, 'rgba(15, 23, 42, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 1.35, 0, Math.PI * 2);
      ctx.fill();

      const bodyGrad = ctx.createRadialGradient(cx - 28, cy - 32, 8, cx, cy, radius);
      bodyGrad.addColorStop(0, `rgba(${primaryRgb}, 0.34)`);
      bodyGrad.addColorStop(0.52, `rgba(${coreRgb}, 0.22)`);
      bodyGrad.addColorStop(1, `rgba(15, 23, 42, 0.28)`);
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fill();

      // Rotating 3D geodesic wireframe
      const ax = 0.28 + Math.sin(t * 0.42) * 0.18;
      const ay = t * 0.34;
      const projected = pts.map(([x, y, z]) => {
        const [rx, ry, rz] = rotate(x, y, z, ax, ay);
        return { x: cx + rx * radius, y: cy + ry * radius, z: rz };
      });

      ctx.lineWidth = 0.9;
      for (const [i, j] of edges) {
        const a = projected[i];
        const b = projected[j];
        const depth = (a.z + b.z) * 0.5;
        const alpha = Math.max(0.08, Math.min(0.56, 0.26 + depth * 0.24));
        ctx.strokeStyle = `rgba(${primaryRgb}, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }

      // Luminous tilted orbital rings
      const drawRing = (rx: number, ry: number, tilt: number, spin: number, lw: number) => {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(tilt + Math.sin(t * 0.28 + spin) * 0.14);
        ctx.strokeStyle = `rgba(${ringRgb}, 0.72)`;
        ctx.lineWidth = lw;
        ctx.shadowColor = `rgba(${coreRgb}, 0.75)`;
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      };
      drawRing(168, 42, -0.78 + t * 0.12, 0.2, 4.2);
      drawRing(176, 36, 0.88 - t * 0.1, 1.4, 2.8);

      // Inner luminous breathing core
      const pulse = 0.92 + Math.sin(t * 2.2) * 0.08;
      const coreGrad = ctx.createRadialGradient(cx, cy, 2, cx, cy, 74 * pulse);
      coreGrad.addColorStop(0, `rgba(255, 255, 255, 0.55)`);
      coreGrad.addColorStop(0.45, `rgba(${primaryRgb}, 0.32)`);
      coreGrad.addColorStop(1, `rgba(${coreRgb}, 0)`);
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, 74 * pulse, 0, Math.PI * 2);
      ctx.fill();

      // Big centered diamond sparkle behind pill
      drawSparkle(cx, cy - 22, 22 * (0.9 + Math.sin(t * 2.8) * 0.1), 0.72);

      // Twinkling 4-point sparkle stars
      for (const s of stars) {
        const tw = 0.35 + 0.65 * Math.abs(Math.sin(t * s.speed + s.phase));
        const sx = cx + s.x + Math.sin(t * 0.7 + s.phase) * 5;
        const sy = cy + s.y + Math.cos(t * 0.6 + s.phase) * 5;
        drawSparkle(sx, sy, s.size * (0.75 + tw * 0.3), tw * 0.92);
      }

      // Floating glowing beads
      for (const b of beads) {
        const a = b.angle + t * b.speed;
        const bx = Math.cos(a) * b.r;
        const by = Math.sin(a) * b.r * 0.55 + Math.sin(t * 1.1 + b.phase) * 26;
        const bz = Math.sin(a);
        const alpha = 0.45 + Math.max(0, bz) * 0.5;
        ctx.fillStyle = `rgba(240, 249, 255, ${alpha.toFixed(3)})`;
        ctx.shadowColor = `rgba(${primaryRgb}, 0.85)`;
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(cx + bx, cy + by, b.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.shadowBlur = 0;

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [isGemini]);

  return (
    <div className="relative rounded-[28px] border border-white/14 bg-gradient-to-br from-[#0e1930]/92 via-[#15203b]/90 to-[#1f1e36]/92 backdrop-blur-2xl shadow-[0_30px_80px_-20px_rgba(2,6,23,0.85)] min-h-[520px] flex flex-col items-center justify-center px-6 py-10 overflow-hidden">
      {/* Subtle warm-right / cool-left cosmic gradient backdrop matching reference */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(620px_420px_at_18%_25%,rgba(56,189,248,0.16),transparent_60%),radial-gradient(540px_400px_at_88%_18%,rgba(245,158,11,0.13),transparent_60%)]"
      />

      {/* Top Mode & Engine Capsule Pill */}
      <div className="relative z-10 inline-flex items-center gap-2.5 px-4 py-2 rounded-full border border-white/18 bg-white/[0.08] backdrop-blur-xl shadow-lg mb-4">
        <span
          className={`w-6 h-6 rounded-full flex items-center justify-center ${
            isProtected
              ? 'bg-emerald-500/25 text-emerald-300'
              : questionMode === 'contextual'
              ? 'bg-amber-500/25 text-amber-300'
              : 'bg-sky-500/25 text-sky-300'
          }`}
        >
          {isProtected ? (
            <Lock className="w-3.5 h-3.5" />
          ) : questionMode === 'contextual' ? (
            <Clock className="w-3.5 h-3.5" />
          ) : (
            <Compass className="w-3.5 h-3.5" />
          )}
        </span>
        <span className="text-[11px] sm:text-xs font-extrabold tracking-[0.18em] text-white uppercase">
          PARASHARA · {questionMode === 'contextual' ? 'CONTEXTUAL 2-YR' : 'GENERAL'}
        </span>
      </div>

      {/* User's Question Text Floating Directly Above the Evolving Orb */}
      <h3 className="relative z-10 text-center text-lg sm:text-2xl font-bold text-white tracking-tight max-w-xl leading-snug drop-shadow-[0_2px_16px_rgba(255,255,255,0.28)] -mb-8 px-4 [text-wrap:balance]">
        {questionText}
      </h3>

      {/* Central Evolving Geodesic Sphere Stage */}
      <div className="relative z-0 flex items-center justify-center my-1">
        <canvas ref={canvasRef} className="max-w-full h-auto" />
        {/* Floating Engine Label Pill inside the glowing core */}
        <div
          className={`pointer-events-none absolute px-4 py-1 rounded-full border text-[11px] font-black tracking-[0.2em] uppercase backdrop-blur-md shadow-xl ${
            isGemini
              ? 'bg-[#07142b]/85 border-sky-300/60 text-sky-100'
              : 'bg-[#1a0b2e]/85 border-purple-300/60 text-purple-100'
          }`}
        >
          {engineLabel}
        </div>
      </div>

      {/* Bottom Pause / Stop Circular Button & Subtle Elapsed Counter */}
      <div className="relative z-10 flex flex-col items-center gap-2 -mt-6">
        <button
          type="button"
          onClick={onCancel}
          title="Stop answering this question"
          aria-label="Stop answering"
          className="w-11 h-11 rounded-full border border-white/22 bg-white/[0.1] hover:bg-rose-500/25 hover:border-rose-400/50 text-rose-400 hover:text-rose-200 backdrop-blur-xl flex items-center justify-center transition shadow-lg cursor-pointer active:scale-95"
        >
          <Pause className="w-4 h-4 fill-current" />
        </button>
        <span className="text-[11px] font-mono tabular-nums text-slate-300/85 tracking-wider">
          Synthesizing Parashara answer · {elapsedSeconds}s
        </span>
      </div>
    </div>
  );
};
