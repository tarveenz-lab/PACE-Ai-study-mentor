import React, { useEffect, useState } from 'react';
import { Keyboard, Square, X } from 'lucide-react';
import type { FoldState } from '../../domain/foldStates';
import type { MentorLocalizedCopy } from '../../domain/mentorUx';
import type { VoiceMachineState } from '../../domain/voiceStateMachine';
import { Fold } from '../fold/Fold';

interface MentorVoiceSheetProps {
  open: boolean;
  voice: VoiceMachineState;
  foldState: FoldState;
  copy: MentorLocalizedCopy;
  onStopAndSend: () => void;
  onCancel: () => void;
  onSwitchToTyping: () => void;
}

const SHEET_EXIT_MS = 160;

/**
 * Concept C Rising Voice Sheet (mobile & tablet):
 * Elevates cleanly above the bottom navigation during active listening/transcribing,
 * placing seamless Fold (96px) at center stage with thumb-zone Stop/Cancel controls
 * while keeping the latest PACE reply readable in the upper portion of the screen.
 */
export const MentorVoiceSheet: React.FC<MentorVoiceSheetProps> = ({
  open,
  voice,
  foldState,
  copy,
  onStopAndSend,
  onCancel,
  onSwitchToTyping,
}) => {
  const [isRendered, setIsRendered] = useState(open);
  const [isClosing, setIsClosing] = useState(false);

  useEffect(() => {
    if (open) {
      setIsRendered(true);
      setIsClosing(false);
      return undefined;
    }

    if (!isRendered) return undefined;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion) {
      setIsClosing(false);
      setIsRendered(false);
      return undefined;
    }

    setIsClosing(true);
    const timer = window.setTimeout(() => {
      setIsClosing(false);
      setIsRendered(false);
    }, SHEET_EXIT_MS);

    return () => window.clearTimeout(timer);
  }, [open, isRendered]);

  if (!isRendered) return null;

  const isTranscribing =
    voice.status === 'processing' && voice.processingPhase === 'transcribing';

  const heading = isTranscribing ? copy.transcribingStatus : copy.listeningStatus;
  const subtext = isTranscribing
    ? copy.transcribingInline
    : voice.activeCaptureEngine === 'recorder'
      ? copy.listeningHintRecorder
      : copy.listeningHintLive;

  return (
    <div
      role="region"
      aria-label="Active voice conversation sheet"
      aria-hidden={isClosing || undefined}
      data-testid="mentor-voice-sheet"
      data-voice-state={voice.status}
      data-sheet-closing={isClosing ? 'true' : undefined}
      className={`${
        isClosing
          ? 'mentor-sheet-exit pointer-events-none absolute inset-x-0 bottom-0 z-20'
          : 'mentor-sheet-enter shrink-0'
      } flex h-[52dvh] min-h-[388px] max-h-[452px] flex-col justify-between rounded-t-3xl border-t border-[#E6DFD6] bg-[#FEF6F3] px-5 pb-3 pt-3 shadow-[0_-12px_36px_rgba(30,37,84,0.09)] lg:hidden`}
    >
      <div>
        {/* Subtle sheet affordance bar */}
        <div
          aria-hidden="true"
          className="mx-auto mb-2.5 h-1 w-10 rounded-full bg-[#DED4CA]"
        />

        {/* Seamless 96px Fold centerpiece */}
        <div className="flex flex-col items-center text-center">
          <Fold
            state={foldState}
            size="lg"
            variant="seamless"
            testId="mentor-sheet-fold"
          />

          <p
            aria-live="polite"
            data-testid="voice-sheet-heading"
            className="mt-2 font-display text-base font-semibold text-[#1E2554]"
          >
            {heading}
          </p>
          <p className="mt-0.5 max-w-[300px] text-xs leading-relaxed text-[#5A6070]">
            {subtext}
          </p>
        </div>
      </div>

      {/* Live transcript preview */}
      <div
        data-testid="live-transcript-box"
        aria-live="polite"
        className="my-3 min-h-[64px] flex-1 overflow-y-auto rounded-2xl border border-[#EAE1D8] bg-white/95 px-4 py-3 text-left text-sm leading-relaxed text-[#1A1D26]"
      >
        {voice.liveTranscript ? (
          <span>{voice.liveTranscript}</span>
        ) : (
          <span className="text-[#7E8494]">
            {isTranscribing
              ? copy.transcribingInline
              : voice.activeCaptureEngine === 'recorder'
                ? copy.recordingAudio
                : copy.waitingForVoice}
          </span>
        )}
      </div>

      <div>
        {/* Thumb-zone primary controls (>= 48px height) */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={isTranscribing || isClosing}
            data-testid="voice-sheet-stop-send-btn"
            onClick={onStopAndSend}
            className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-2xl bg-[#B83B4B] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#A13140] active:scale-[0.99] disabled:opacity-50"
          >
            <Square className="h-4 w-4 fill-current" aria-hidden="true" />
            <span className="whitespace-nowrap">{copy.stopAndSendLabel}</span>
          </button>

          <button
            type="button"
            disabled={isClosing}
            data-testid="voice-sheet-cancel-btn"
            onClick={onCancel}
            aria-label="Cancel voice recording"
            className="inline-flex min-h-[48px] min-w-[100px] items-center justify-center gap-1.5 rounded-2xl border border-[#DDD4CA] bg-white px-4 py-2.5 text-sm font-medium text-[#454B59] transition-colors hover:bg-[#F8F7F4] disabled:opacity-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
            <span className="whitespace-nowrap">{copy.cancelLabel}</span>
          </button>
        </div>

        <div className="mt-1 flex justify-center">
          <button
            type="button"
            disabled={isClosing}
            data-testid="voice-sheet-type-btn"
            onClick={onSwitchToTyping}
            className="inline-flex min-h-[44px] items-center gap-1.5 px-3 text-xs font-medium text-[#5A6070] transition-colors hover:text-[#1E2554]"
          >
            <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{copy.typeInsteadLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
