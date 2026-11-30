import React from 'react';
import { Coffee, Pause, Play, Maximize2 } from 'lucide-react';
import {
  computeBreakTiming,
  computeSessionTiming,
  formatClockSeconds,
} from '../domain/studySession';
import type { BreakSession, StudySession } from '../types/pace';

interface ActiveSessionBannerProps {
  nowMs: number;
  activeSession: StudySession | null;
  activeBreak: BreakSession | null;
  restoredSessionNotice: boolean;
  overlayOpen: boolean;
  onOpenOverlay: () => void;
  onPauseSession: () => void;
  onResumeSession: () => void;
  onPauseBreak: () => void;
  onResumeBreak: () => void;
  onDismissRestoredNotice: () => void;
}

export const ActiveSessionBanner: React.FC<ActiveSessionBannerProps> = ({
  nowMs,
  activeSession,
  activeBreak,
  restoredSessionNotice,
  overlayOpen,
  onOpenOverlay,
  onPauseSession,
  onResumeSession,
  onPauseBreak,
  onResumeBreak,
  onDismissRestoredNotice,
}) => {
  if (overlayOpen) return null;

  // 1. Active / Paused / Completed Study Session Mini-Bar (includes reload recovery notice)
  if (activeSession) {
    const isRunning = activeSession.state === 'RUNNING';
    const isPaused = activeSession.state === 'PAUSED';
    const isCompleted = activeSession.state === 'COMPLETED';
    const timing = computeSessionTiming(activeSession, nowMs);

    return (
      <div
        role="region"
        aria-label={
          restoredSessionNotice
            ? 'Recovered study session'
            : 'Active study session status'
        }
        data-testid={
          restoredSessionNotice ? 'session-recovery-banner' : 'active-session-minibar'
        }
        className="border-b border-[#D4DAFA] bg-[#EEF0FD]/90"
      >
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2.5 px-4 py-2 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                isCompleted
                  ? 'bg-[#2D7A56]'
                  : isPaused
                    ? 'bg-[#B4690E]'
                    : 'bg-[#4355D6]'
              }`}
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-[#1E2554]">
                {restoredSessionNotice
                  ? `Session restored (${isCompleted ? 'ready to log' : isPaused ? 'paused' : 'running'}): `
                  : isCompleted
                    ? 'Session complete — '
                    : isPaused
                      ? 'Paused · '
                      : 'Studying · '}
                {activeSession.subject ? `${activeSession.subject} · ` : ''}
                {activeSession.taskTitle || activeSession.topic}
              </p>
              <p className="font-mono text-[11px] text-[#454B59] tabular-nums">
                {isCompleted
                  ? 'Tap to record how it went'
                  : `${formatClockSeconds(timing.remainingSec)} remaining`}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {isRunning && (
              <button
                type="button"
                onClick={onPauseSession}
                aria-label="Pause study session"
                className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-[#C9D0F5] bg-white px-3 text-xs font-medium text-[#1E2554] hover:bg-[#FAF9F6] whitespace-nowrap"
              >
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Pause</span>
              </button>
            )}
            {isPaused && (
              <button
                type="button"
                onClick={() => {
                  onDismissRestoredNotice();
                  onResumeSession();
                }}
                aria-label="Resume study session"
                className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-[#1E2554] px-3 text-xs font-semibold text-white hover:bg-[#2C3570] whitespace-nowrap"
              >
                <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                <span>Resume</span>
              </button>
            )}
            <button
              type="button"
              data-testid="return-to-session-btn"
              onClick={() => {
                onDismissRestoredNotice();
                onOpenOverlay();
              }}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#4355D6] px-3 text-xs font-semibold text-white hover:bg-[#3746BC] whitespace-nowrap"
            >
              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">
                {isCompleted ? 'Reflect now' : 'Return to session'}
              </span>
              <span className="sm:hidden">
                {isCompleted ? 'Reflect' : 'Open'}
              </span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 2. Minimized Active Break Mini-Bar
  if (activeBreak) {
    const timing = computeBreakTiming(activeBreak, nowMs);
    const isBreakDone = activeBreak.state === 'COMPLETED';
    const isBreakPaused = activeBreak.state === 'PAUSED';

    return (
      <div
        role="region"
        aria-label="Active study break status"
        data-testid="active-break-minibar"
        className="border-b border-[#CBE5D6] bg-[#EDF7F1]"
      >
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2.5 px-4 py-2 sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <Coffee className="h-4 w-4 shrink-0 text-[#2D7A56]" aria-hidden="true" />
            <p className="truncate text-xs font-semibold text-[#1F5C3F] tabular-nums">
              {isBreakDone
                ? 'Break complete — continue whenever you’re ready'
                : isBreakPaused
                  ? `Break paused · ${formatClockSeconds(timing.remainingSec)} left`
                  : `On break · ${formatClockSeconds(timing.remainingSec)} left`}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {!isBreakDone && (
              <button
                type="button"
                onClick={isBreakPaused ? onResumeBreak : onPauseBreak}
                className="min-h-[40px] rounded-xl border border-[#BBDCC8] bg-white px-3 text-xs font-medium text-[#1F5C3F] whitespace-nowrap"
              >
                {isBreakPaused ? 'Resume' : 'Pause'}
              </button>
            )}
            <button
              type="button"
              onClick={onOpenOverlay}
              className="min-h-[40px] rounded-xl bg-[#2D7A56] px-3 text-xs font-semibold text-white hover:bg-[#236345] whitespace-nowrap"
            >
              Open break
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
};
