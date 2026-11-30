import React from 'react';
import {
  AlertCircle,
  Loader2,
  Mic,
  Pause,
  Play,
  Square,
  Volume2,
} from 'lucide-react';
import type {
  VoiceInteractionState,
  VoiceProcessingPhase,
} from '../domain/voiceStateMachine';

export type VoiceOrbState =
  | VoiceInteractionState
  | 'transcribing'
  | 'thinking';

interface VoiceOrbProps {
  state: VoiceOrbState;
  processingPhase?: VoiceProcessingPhase | null;
  isSpeechPaused?: boolean;
  onPress: () => void;
  disabled?: boolean;
  size?: 'md' | 'lg';
  label?: string;
}

function normalizeOrbState(state: VoiceOrbState): VoiceInteractionState {
  if (state === 'transcribing' || state === 'thinking') return 'processing';
  return state;
}

export const VoiceOrb: React.FC<VoiceOrbProps> = ({
  state,
  processingPhase = null,
  isSpeechPaused = false,
  onPress,
  disabled = false,
  size = 'lg',
  label,
}) => {
  const normalized = normalizeOrbState(state);
  const isLg = size === 'lg';
  const dim = isLg ? 'h-24 w-24' : 'h-16 w-16';
  const outerRingDim = isLg ? 'h-32 w-32' : 'h-22 w-22';
  const innerRingDim = isLg ? 'h-28 w-28' : 'h-19 w-19';

  const ariaText =
    label ??
    (normalized === 'listening'
      ? 'Stop listening and send to PACE'
      : normalized === 'speaking'
        ? isSpeechPaused
          ? 'Resume PACE voice playback'
          : 'Pause PACE voice playback'
        : normalized === 'processing'
          ? processingPhase === 'transcribing'
            ? 'PACE is transcribing your voice'
            : 'PACE is thinking'
          : normalized === 'error'
            ? 'Retry talking to PACE'
            : 'Talk to PACE');

  return (
    <div
      className="relative inline-flex items-center justify-center"
      data-voice-state={normalized}
      data-testid="voice-orb-container"
    >
      {/* Truthful state-driven rings: only rendered during active LISTENING or SPEAKING */}
      {normalized === 'listening' && (
        <>
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute rounded-full bg-[#B83B4B]/12 motion-safe:animate-ping [animation-duration:2.2s] ${outerRingDim}`}
          />
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute rounded-full border border-[#B83B4B]/30 bg-[#B83B4B]/10 ${innerRingDim}`}
          />
        </>
      )}

      {normalized === 'speaking' && !isSpeechPaused && (
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute rounded-full border border-[#4355D6]/25 bg-[#4355D6]/10 motion-safe:animate-pulse ${outerRingDim}`}
        />
      )}

      {normalized === 'processing' && (
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute rounded-full border-2 border-dashed border-[#4355D6]/30 motion-safe:animate-spin [animation-duration:6s] ${innerRingDim}`}
        />
      )}

      {normalized === 'error' && (
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute rounded-full border border-[#D9822B]/35 bg-[#FEF6EB] ${innerRingDim}`}
        />
      )}

      <button
        type="button"
        onClick={onPress}
        disabled={disabled || normalized === 'processing'}
        aria-label={ariaText}
        aria-busy={normalized === 'processing'}
        data-voice-state={normalized}
        className={`relative z-10 flex items-center justify-center rounded-full transition-all duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4355D6] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F8F7F4] disabled:cursor-wait disabled:opacity-90 ${dim} ${
          normalized === 'listening'
            ? 'bg-[#B83B4B] text-white shadow-lg shadow-[#B83B4B]/25 hover:bg-[#A13140]'
            : normalized === 'processing'
              ? 'bg-[#1E2554] text-white shadow-md shadow-[#1E2554]/20'
              : normalized === 'speaking'
                ? 'bg-[#1E2554] text-white shadow-lg shadow-[#1E2554]/20 hover:bg-[#2A336D]'
                : normalized === 'error'
                  ? 'bg-[#B45309] text-white shadow-md shadow-[#B45309]/20 hover:bg-[#92400E]'
                  : 'bg-[#4355D6] text-white shadow-lg shadow-[#4355D6]/20 hover:bg-[#3746BC]'
        }`}
      >
        {normalized === 'listening' ? (
          <Square className={isLg ? 'h-7 w-7 fill-current' : 'h-5 w-5 fill-current'} />
        ) : normalized === 'processing' ? (
          <Loader2
            className={`${isLg ? 'h-8 w-8' : 'h-6 w-6'} motion-safe:animate-spin`}
            aria-hidden="true"
          />
        ) : normalized === 'speaking' ? (
          isSpeechPaused ? (
            <Play className={isLg ? 'h-8 w-8 translate-x-0.5 fill-current' : 'h-6 w-6 translate-x-0.5 fill-current'} />
          ) : (
            <span className="flex items-center justify-center">
              <Volume2 className={isLg ? 'h-8 w-8' : 'h-6 w-6'} aria-hidden="true" />
              <Pause className="sr-only" aria-hidden="true" />
            </span>
          )
        ) : normalized === 'error' ? (
          <AlertCircle className={isLg ? 'h-8 w-8' : 'h-6 w-6'} aria-hidden="true" />
        ) : (
          <Mic className={isLg ? 'h-8 w-8' : 'h-6 w-6'} aria-hidden="true" />
        )}
      </button>
    </div>
  );
};
