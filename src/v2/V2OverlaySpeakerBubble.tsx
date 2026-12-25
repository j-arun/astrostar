import React from 'react';
import { Loader2, Volume2, VolumeX, X } from 'lucide-react';
import type { OverlayPredictionProvider } from './overlaySpeakerService';

export interface OverlaySpeakerBubbleState {
  status: 'loading' | 'speaking' | 'done' | 'error';
  title: string;        // e.g. "Sun over VEN · Venus"
  modeLabel: string;    // e.g. "Trio Same-Star Combo"
  provider: OverlayPredictionProvider;
  text: string;
  aspectSummary: string;
  fadingOut?: boolean;
}

interface V2OverlaySpeakerBubbleProps {
  state: OverlaySpeakerBubbleState | null;
  onStopAndClose: () => void;
}

export const V2OverlaySpeakerBubble: React.FC<V2OverlaySpeakerBubbleProps> = ({
  state,
  onStopAndClose
}) => {
  if (!state) return null;

  const isGemini = state.provider === 'gemini_pro';

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed bottom-6 left-1/2 -translate-x-1/2 z-[120] w-[min(92vw,560px)] transition-all duration-500 ${
        state.fadingOut
          ? 'opacity-0 translate-y-3 pointer-events-none'
          : 'opacity-100 translate-y-0'
      }`}
    >
      <div className="v2-twilight-canvas rounded-2xl border border-white/25 shadow-[0_24px_64px_-12px_rgba(2,6,23,0.9),0_0_28px_rgba(138,212,255,0.2)] px-4 py-3.5 text-white space-y-2 backdrop-blur-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0 flex-wrap">
            <span
              className={`w-7 h-7 rounded-full flex items-center justify-center border shrink-0 ${
                state.status === 'speaking'
                  ? 'bg-[#ffd56b]/25 border-[#ffd56b]/60 text-[#ffe082] animate-pulse'
                  : state.status === 'loading'
                  ? 'bg-sky-400/20 border-sky-300/50 text-sky-200'
                  : state.status === 'error'
                  ? 'bg-rose-500/20 border-rose-300/50 text-rose-200'
                  : 'bg-emerald-400/20 border-emerald-300/50 text-emerald-200'
              }`}
            >
              {state.status === 'loading' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : state.status === 'error' ? (
                <VolumeX className="w-3.5 h-3.5" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" />
              )}
            </span>

            <span className="text-xs font-bold text-white truncate">
              {state.title}
            </span>

            <span className="text-[9.5px] font-semibold px-1.5 py-0.5 rounded bg-white/12 border border-white/18 text-sky-100">
              {state.modeLabel}
            </span>

            <span
              className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded border ${
                isGemini
                  ? 'bg-sky-500/20 border-sky-300/45 text-sky-200'
                  : 'bg-purple-500/20 border-purple-300/45 text-purple-200'
              }`}
            >
              {isGemini ? 'Gemini' : 'Fable'}
            </span>
          </div>

          <button
            type="button"
            onClick={onStopAndClose}
            className="w-6 h-6 rounded-full bg-white/[0.10] hover:bg-white/[0.22] flex items-center justify-center text-slate-200 cursor-pointer shrink-0 transition"
            title="Stop audio and dismiss"
            aria-label="Stop audio and dismiss"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Spoken Verdict Body */}
        {state.status === 'loading' ? (
          <p className="text-xs text-sky-100/85 leading-relaxed">
            Checking aspects and preparing spoken readout via {isGemini ? 'Gemini' : 'Fable'}...
          </p>
        ) : (
          <p className={`text-[12.5px] leading-relaxed ${state.status === 'error' ? 'text-rose-200' : 'text-slate-100'}`}>
            {state.text}
          </p>
        )}

        {/* Tiny aspect footer */}
        {state.aspectSummary && (
          <div className="pt-1.5 border-t border-white/10 text-[9.5px] font-mono text-sky-100/75 truncate">
            Aspects: {state.aspectSummary}
          </div>
        )}
      </div>
    </div>
  );
};
