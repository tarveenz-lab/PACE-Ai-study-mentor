import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  Coffee,
  HelpCircle,
  Minimize2,
  Pause,
  Play,
  RefreshCw,
  Square,
  X,
} from 'lucide-react';
import {
  BREAK_SUGGESTIONS,
  computeBreakTiming,
  computeSessionTiming,
  formatClockSeconds,
  formatRecordedDuration,
  MAX_CUSTOM_BREAK_MIN,
  MIN_CUSTOM_BREAK_MIN,
  QUICK_BREAK_DURATIONS_MIN,
} from '../domain/studySession';
import { isValidTaskCompletionForFold } from '../domain/foldStates';
import { Fold } from './fold/Fold';
import { useFold } from './fold/FoldController';
import type {
  BreakSession,
  StudySession,
  StudySessionOutcome,
  StudyTask,
} from '../types/pace';

interface StudySessionOverlayProps {
  open: boolean;
  nowMs: number;
  activeSession: StudySession | null;
  activeBreak: BreakSession | null;
  linkedTask: StudyTask | null;
  testBreakDurationSec?: number | null;
  onMinimize: () => void;
  onPauseSession: () => void;
  onResumeSession: () => void;
  onEndSessionEarly: () => void;
  onCancelSession: () => void;
  onAskPaceDuringSession: (prompt: string) => void;
  onSubmitReflection: (options: {
    outcome: StudySessionOutcome;
    reflection?: string;
    confirmTaskCompleted?: boolean;
  }) => { ok: boolean; error?: string };
  onStartBreak: (durationSec: number) => void;
  onPauseBreak: () => void;
  onResumeBreak: () => void;
  onFinishBreakEarly: () => void;
  onDismissBreak: () => void;
  onStartSmallerFollowUp: (sessionSnapshot: StudySession, durationMin: number) => void;
  onOpenReplan: () => void;
  onOpenNextSessionPicker: () => void;
}

const OUTCOME_CARDS: {
  id: StudySessionOutcome;
  title: string;
  subtitle: string;
}[] = [
  {
    id: 'finished',
    title: 'Finished',
    subtitle: 'Completed what I set out to do in this block.',
  },
  {
    id: 'partial',
    title: 'Partially done',
    subtitle: 'Made honest progress, with some parts still left.',
  },
  {
    id: 'struggling',
    title: 'Still struggling',
    subtitle: 'Got stuck on concepts, questions, or how to approach it.',
  },
  {
    id: 'interrupted',
    title: 'Interrupted',
    subtitle: 'Something pulled me away or time shifted unexpectedly.',
  },
];

export const StudySessionOverlay: React.FC<StudySessionOverlayProps> = ({
  open,
  nowMs,
  activeSession,
  activeBreak,
  linkedTask,
  testBreakDurationSec,
  onMinimize,
  onPauseSession,
  onResumeSession,
  onEndSessionEarly,
  onCancelSession,
  onAskPaceDuringSession,
  onSubmitReflection,
  onStartBreak,
  onPauseBreak,
  onResumeBreak,
  onFinishBreakEarly,
  onDismissBreak,
  onStartSmallerFollowUp,
  onOpenReplan,
  onOpenNextSessionPicker,
}) => {
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [selectedOutcome, setSelectedOutcome] = useState<StudySessionOutcome | null>(null);
  const [confirmTaskCompleted, setConfirmTaskCompleted] = useState(false);
  const [reflectionText, setReflectionText] = useState('');
  const [savedSummary, setSavedSummary] = useState<{
    session: StudySession;
    outcome: StudySessionOutcome;
    taskMarkedComplete: boolean;
  } | null>(null);
  const [customBreakInput, setCustomBreakInput] = useState('');
  const [breakError, setBreakError] = useState<string | null>(null);
  const { triggerEncouragement } = useFold();

  // Reset local reflection state whenever a new session ID enters COMPLETED
  useEffect(() => {
    if (activeSession?.state === 'COMPLETED') {
      setSelectedOutcome(null);
      setConfirmTaskCompleted(false);
      setReflectionText('');
      setConfirmCancel(false);
      setSavedSummary(null);
    }
  }, [activeSession?.id, activeSession?.state]);

  // Clear savedSummary if a fresh session starts or modal closes with no break
  useEffect(() => {
    if (activeSession && (activeSession.state === 'RUNNING' || activeSession.state === 'PAUSED')) {
      setSavedSummary(null);
    }
  }, [activeSession]);

  if (!open) return null;

  // Determine which screen to render:
  // 1. Active or Paused study session
  // 2. Completed study session waiting for "How did it go?" reflection
  // 3. Active or Completed Break timer
  // 4. Post-reflection next-step / optional break choice
  const isStudying =
    activeSession &&
    (activeSession.state === 'RUNNING' || activeSession.state === 'PAUSED');
  const isReflecting = activeSession && activeSession.state === 'COMPLETED';
  const isBreakActive = Boolean(activeBreak);

  if (!isStudying && !isReflecting && !isBreakActive && !savedSummary) {
    return null;
  }

  const handleSaveReflection = (
    nextAction?: 'break' | 'smaller' | 'replan' | 'mentor_explain' | 'mentor_practice' | 'mentor_steps' | 'close',
  ) => {
    if (!activeSession || !selectedOutcome) return;
    const snapshot = activeSession;
    const taskConfirm = selectedOutcome === 'finished' && confirmTaskCompleted;

    const res = onSubmitReflection({
      outcome: selectedOutcome,
      reflection: reflectionText.trim() || undefined,
      confirmTaskCompleted: taskConfirm,
    });
    if (!res.ok) return;

    if (
      taskConfirm &&
      isValidTaskCompletionForFold(linkedTask?.status, 'completed')
    ) {
      triggerEncouragement('task_completed');
    } else if (selectedOutcome === 'interrupted' && nextAction === 'smaller') {
      triggerEncouragement('resumed_after_interruption');
    }

    const topicLabel = snapshot.topic || snapshot.taskTitle || 'this topic';
    const noteSuffix = reflectionText.trim() ? ` Specifically: "${reflectionText.trim()}".` : '';

    if (nextAction === 'mentor_explain') {
      onMinimize();
      onAskPaceDuringSession(
        `I just finished a study session on "${topicLabel}" and I'm still struggling to understand the core concept.${noteSuffix} Can you explain it simply step by step?`,
      );
      return;
    }

    if (nextAction === 'mentor_practice') {
      onMinimize();
      onAskPaceDuringSession(
        `I'm struggling with questions in "${topicLabel}".${noteSuffix} Walk me through one guided practice problem step by step.`,
      );
      return;
    }

    if (nextAction === 'mentor_steps') {
      onMinimize();
      onAskPaceDuringSession(
        `"${topicLabel}" feels heavy right now.${noteSuffix} Help me break it into small 15-minute steps.`,
      );
      return;
    }

    if (nextAction === 'replan') {
      setSavedSummary(null);
      onMinimize();
      onOpenReplan();
      return;
    }

    if (nextAction === 'smaller') {
      setSavedSummary(null);
      onStartSmallerFollowUp(snapshot, 15);
      return;
    }

    if (nextAction === 'close') {
      setSavedSummary(null);
      onMinimize();
      return;
    }

    // Default: show calm saved confirmation + optional break selector
    setSavedSummary({
      session: snapshot,
      outcome: selectedOutcome,
      taskMarkedComplete: taskConfirm,
    });
  };

  const handleLaunchBreak = (minutes: number) => {
    if (testBreakDurationSec && testBreakDurationSec > 0) {
      setBreakError(null);
      setSavedSummary(null);
      onStartBreak(testBreakDurationSec);
      return;
    }
    if (
      !Number.isFinite(minutes) ||
      minutes < MIN_CUSTOM_BREAK_MIN ||
      minutes > MAX_CUSTOM_BREAK_MIN
    ) {
      setBreakError(
        `Choose a break between ${MIN_CUSTOM_BREAK_MIN} and ${MAX_CUSTOM_BREAK_MIN} minutes.`,
      );
      return;
    }
    setBreakError(null);
    setSavedSummary(null);
    onStartBreak(Math.round(minutes) * 60);
  };

  // --- 1. FOCUSED STUDY SESSION VIEW ---
  if (isStudying && activeSession) {
    const timing = computeSessionTiming(activeSession, nowMs);
    const isPaused = activeSession.state === 'PAUSED';

    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Focused study session"
        data-testid="focus-session-overlay"
        data-session-state={activeSession.state}
        className="fixed inset-0 z-50 flex flex-col bg-[#F8F7F4] text-[#1A1D26]"
      >
        {/* Minimal Quiet Top Bar */}
        <header className="mx-auto flex w-full max-w-2xl items-center justify-between px-5 pt-5 sm:px-6 sm:pt-7">
          <div className="flex items-center gap-2.5 text-xs font-medium text-[#5A6070]">
            <Fold
              state={isPaused ? 'idle' : 'resting'}
              size="xs"
              staticMode={!isPaused}
              animated={isPaused}
              testId="focus-fold"
              decorative
            />
            <span
              className={`h-2 w-2 rounded-full ${
                isPaused ? 'bg-[#B4690E]' : 'bg-[#2D7A56]'
              }`}
              aria-hidden="true"
            />
            <span>{isPaused ? 'Session paused' : 'Focusing'}</span>
            {activeSession.subject && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-[#1E2554]">{activeSession.subject}</span>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={onMinimize}
            data-testid="minimize-session-btn"
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#E2DFD7] bg-white px-3 text-xs font-medium text-[#454B59] hover:bg-[#FAF9F6]"
          >
            <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Keep in background</span>
          </button>
        </header>

        {/* Distraction-Free Center Canvas */}
        <div className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center px-5 pb-10 pt-4 text-center sm:px-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#4355D6]">
            {activeSession.topic}
          </p>
          <h1 className="mt-2 font-display text-xl font-bold leading-snug text-[#1E2554] sm:text-2xl">
            {activeSession.taskTitle || activeSession.goal}
          </h1>
          {activeSession.goal && activeSession.goal !== activeSession.taskTitle && (
            <p className="mt-2 max-w-md text-sm leading-relaxed text-[#5A6070]">
              {activeSession.goal}
            </p>
          )}

          {/* Calm Tabular Countdown */}
          <div className="mt-8 w-full max-w-sm rounded-3xl border border-[#E7E5E0] bg-white px-6 py-8 shadow-xs">
            <p
              data-testid="session-countdown-clock"
              className="font-mono text-5xl font-bold tracking-tight text-[#1E2554] tabular-nums sm:text-6xl"
            >
              {formatClockSeconds(timing.remainingSec)}
            </p>
            <p
              data-testid="session-elapsed-label"
              className="mt-2 text-xs text-[#646A7A] tabular-nums"
            >
              Recorded: {formatRecordedDuration(timing.elapsedSec)} of{' '}
              {formatRecordedDuration(activeSession.plannedDurationSec)}
            </p>

            {/* Quiet Progress Bar */}
            <div className="mt-5 h-2 w-full overflow-hidden rounded-full bg-[#EFECE6]">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  isPaused ? 'bg-[#B4690E]' : 'bg-[#4355D6]'
                }`}
                style={{ width: `${timing.progressPercent}%` }}
              />
            </div>

            {/* Primary Controls */}
            <div className="mt-6 flex items-center justify-center gap-3">
              {isPaused ? (
                <button
                  type="button"
                  onClick={onResumeSession}
                  data-testid="resume-session-btn"
                  className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#1E2554] px-5 text-sm font-semibold text-white hover:bg-[#2C3570]"
                >
                  <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                  <span>Resume</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onPauseSession}
                  data-testid="pause-session-btn"
                  className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl border border-[#DDDAD2] bg-[#FAF9F6] px-5 text-sm font-semibold text-[#1E2554] hover:bg-[#EFECE6]"
                >
                  <Pause className="h-4 w-4" aria-hidden="true" />
                  <span>Pause</span>
                </button>
              )}

              <button
                type="button"
                onClick={onEndSessionEarly}
                data-testid="end-session-btn"
                className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl border border-[#4355D6] bg-[#EEF0FD]/60 px-5 text-sm font-semibold text-[#1E2554] hover:bg-[#EEF0FD]"
              >
                <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                <span>End session</span>
              </button>
            </div>
          </div>

          {/* Calm Mentor Access + Honest Cancel */}
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              data-testid="ask-pace-during-session-btn"
              onClick={() => {
                onMinimize();
                onAskPaceDuringSession(
                  `I'm currently in a study session on "${activeSession.topic}" (${activeSession.subject ?? 'self-study'}). I need a quick hint or help getting unstuck.`,
                );
              }}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-[#DDDAD2] bg-white px-4 text-xs font-semibold text-[#4355D6] hover:bg-[#EEF0FD]/40"
            >
              <HelpCircle className="h-4 w-4" aria-hidden="true" />
              <span>Ask PACE for help</span>
            </button>

            {!confirmCancel ? (
              <button
                type="button"
                onClick={() => setConfirmCancel(true)}
                data-testid="cancel-session-trigger"
                className="min-h-[42px] rounded-xl px-3 text-xs font-medium text-[#646A7A] hover:text-[#B83B4B]"
              >
                Cancel session
              </button>
            ) : (
              <div className="flex items-center gap-2 rounded-xl border border-[#F0D5D8] bg-white px-3 py-1.5 text-xs">
                <span className="text-[#5A6070]">Discard without logging?</span>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmCancel(false);
                    onCancelSession();
                  }}
                  data-testid="confirm-cancel-session-btn"
                  className="font-semibold text-[#B83B4B] hover:underline"
                >
                  Yes, cancel
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmCancel(false)}
                  className="font-medium text-[#5A6070] hover:text-[#1A1D26]"
                >
                  Keep
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // --- 2. SESSION COMPLETION & REFLECTION VIEW ---
  if (isReflecting && activeSession) {
    const recordedLabel = formatRecordedDuration(activeSession.accumulatedStudySec);
    const plannedLabel = formatRecordedDuration(activeSession.plannedDurationSec);

    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="session-reflection-heading"
        data-testid="session-reflection-view"
        className="fixed inset-0 z-50 flex items-end justify-center bg-[#1E2554]/40 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      >
        <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-[#2D7A56]">
                {activeSession.endedEarly ? 'Session ended' : 'Session complete'} · Recorded{' '}
                {recordedLabel} of {plannedLabel}
              </p>
              <h2
                id="session-reflection-heading"
                className="mt-1 font-display text-2xl font-bold text-[#1E2554]"
              >
                How did it go?
              </h2>
              <p className="mt-1 text-xs text-[#5A6070]">
                {activeSession.subject ? `${activeSession.subject} · ` : ''}
                {activeSession.taskTitle || activeSession.topic}
              </p>
            </div>
          </div>

          {/* 4 Calm Outcomes */}
          <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {OUTCOME_CARDS.map((card) => {
              const active = selectedOutcome === card.id;
              return (
                <button
                  key={card.id}
                  type="button"
                  data-testid={`outcome-${card.id}`}
                  aria-pressed={active}
                  onClick={() => {
                    setSelectedOutcome(card.id);
                    if (card.id !== 'finished') {
                      setConfirmTaskCompleted(false);
                    }
                  }}
                  className={`rounded-2xl border p-3.5 text-left transition-colors ${
                    active
                      ? 'border-[#4355D6] bg-[#EEF0FD]/70'
                      : 'border-[#E7E5E0] bg-[#FAF9F6] hover:border-[#CFCBC2]'
                  }`}
                >
                  <p className="text-sm font-semibold text-[#1E2554]">{card.title}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-[#5A6070]">
                    {card.subtitle}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Context-specific honest follow-up per outcome */}
          {selectedOutcome && (
            <div className="mt-5 space-y-4 rounded-2xl border border-[#EFECE6] bg-[#FAF9F6] p-4">
              {selectedOutcome === 'finished' && linkedTask && (
                <label className="flex cursor-pointer items-start gap-3 text-sm text-[#1A1D26]">
                  <input
                    type="checkbox"
                    data-testid="confirm-task-completed-checkbox"
                    checked={confirmTaskCompleted}
                    onChange={(e) => setConfirmTaskCompleted(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-[#CFCBC2] accent-[#2D7A56]"
                  />
                  <span>
                    <span className="font-semibold">Mark linked task as completed</span>
                    <span className="mt-0.5 block text-xs text-[#5A6070]">
                      Only check this if “{linkedTask.title}” itself is fully done. Otherwise PACE records this session as progress without closing the task.
                    </span>
                  </span>
                </label>
              )}

              {selectedOutcome === 'interrupted' && (
                <p className="text-xs leading-relaxed text-[#454B59]">
                  Interruptions happen — no guilt. PACE saves the {recordedLabel} you put in so you can pick up smoothly or adjust today’s plan.
                </p>
              )}

              <div>
                <label
                  htmlFor="session-reflection-note"
                  className="block text-xs font-medium text-[#454B59]"
                >
                  {selectedOutcome === 'partial'
                    ? 'Optional: what part still remains?'
                    : selectedOutcome === 'struggling'
                      ? 'Optional: what felt confusing or stuck?'
                      : 'Optional quick reflection'}
                </label>
                <input
                  id="session-reflection-note"
                  type="text"
                  value={reflectionText}
                  onChange={(e) => setReflectionText(e.target.value)}
                  placeholder={
                    selectedOutcome === 'partial'
                      ? 'e.g., 5 PYQs left to solve'
                      : selectedOutcome === 'struggling'
                        ? 'e.g., Confused about choosing Gaussian surface'
                        : 'One brief note for your own reference'
                  }
                  className="mt-1.5 min-h-[42px] w-full rounded-xl border border-[#DDDAD2] bg-white px-3 text-sm text-[#1A1D26] focus:border-[#4355D6] focus:outline-none"
                />
              </div>

              {/* Outcome-specific actions */}
              {selectedOutcome === 'finished' && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    data-testid="save-reflection-btn"
                    onClick={() => handleSaveReflection('break')}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#1E2554] px-5 text-xs font-semibold text-white hover:bg-[#2C3570]"
                  >
                    <Check className="h-4 w-4" aria-hidden="true" />
                    <span>Save & choose break or next step</span>
                  </button>
                </div>
              )}

              {selectedOutcome === 'partial' && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    data-testid="save-reflection-btn"
                    onClick={() => handleSaveReflection('break')}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#1E2554] px-4 text-xs font-semibold text-white hover:bg-[#2C3570]"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Save progress</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveReflection('smaller')}
                    className="min-h-[42px] rounded-xl border border-[#4355D6] bg-white px-3.5 text-xs font-semibold text-[#1E2554] hover:bg-[#EEF0FD]/60"
                  >
                    Continue 15-min block
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveReflection('replan')}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#DDDAD2] bg-white px-3.5 text-xs font-medium text-[#454B59] hover:bg-[#F8F7F4]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Replan today</span>
                  </button>
                </div>
              )}

              {selectedOutcome === 'struggling' && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    data-testid="struggling-explain-btn"
                    onClick={() => handleSaveReflection('mentor_explain')}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#4355D6] px-4 text-xs font-semibold text-white hover:bg-[#3746BC]"
                  >
                    <span>Explain concept with PACE</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveReflection('mentor_practice')}
                    className="min-h-[42px] rounded-xl border border-[#4355D6] bg-white px-3.5 text-xs font-semibold text-[#1E2554] hover:bg-[#EEF0FD]/60"
                  >
                    Guided practice
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveReflection('mentor_steps')}
                    className="min-h-[42px] rounded-xl border border-[#DDDAD2] bg-white px-3.5 text-xs font-medium text-[#454B59] hover:bg-[#F8F7F4]"
                  >
                    Break into smaller steps
                  </button>
                  <button
                    type="button"
                    data-testid="save-reflection-btn"
                    onClick={() => handleSaveReflection('break')}
                    className="min-h-[42px] rounded-xl px-3 text-xs font-medium text-[#646A7A] hover:text-[#1A1D26]"
                  >
                    Just save for now
                  </button>
                </div>
              )}

              {selectedOutcome === 'interrupted' && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleSaveReflection('smaller')}
                    className="min-h-[42px] rounded-xl bg-[#1E2554] px-4 text-xs font-semibold text-white hover:bg-[#2C3570]"
                  >
                    Try a shorter 15-min block
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveReflection('replan')}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#4355D6] bg-white px-3.5 text-xs font-semibold text-[#1E2554] hover:bg-[#EEF0FD]/60"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Adjust today’s plan</span>
                  </button>
                  <button
                    type="button"
                    data-testid="save-reflection-btn"
                    onClick={() => handleSaveReflection('close')}
                    className="min-h-[42px] rounded-xl border border-[#DDDAD2] bg-white px-3.5 text-xs font-medium text-[#454B59]"
                  >
                    Save & close
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  // --- 3. ACTIVE OR COMPLETED BREAK TIMER VIEW ---
  if (isBreakActive && activeBreak) {
    const timing = computeBreakTiming(activeBreak, nowMs);
    const isBreakDone = activeBreak.state === 'COMPLETED';
    const isBreakPaused = activeBreak.state === 'PAUSED';
    const suggestionIndex =
      Math.floor((activeBreak.createdAtMs / 1000) % BREAK_SUGGESTIONS.length);
    const suggestion = BREAK_SUGGESTIONS[suggestionIndex];

    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Optional study break"
        data-testid="break-overlay"
        data-break-state={activeBreak.state}
        className="fixed inset-0 z-50 flex items-end justify-center bg-[#1E2554]/35 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      >
        <div className="w-full max-w-md rounded-t-3xl bg-white p-6 text-center shadow-xl sm:rounded-3xl">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2D7A56]">
              <Coffee className="h-4 w-4" aria-hidden="true" />
              <span>
                {isBreakDone
                  ? 'Break complete'
                  : isBreakPaused
                    ? 'Break paused'
                    : 'Taking a break'}
              </span>
            </span>
            {!isBreakDone && (
              <button
                type="button"
                onClick={onMinimize}
                aria-label="Minimize break timer"
                className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl text-[#5A6070] hover:bg-[#F8F7F4]"
              >
                <Minimize2 className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>

          {isBreakDone ? (
            <div className="mt-5">
              <h2 className="font-display text-2xl font-bold text-[#1E2554]">
                Break complete
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#5A6070]">
                Continue whenever you’re ready — PACE never starts your next block automatically.
              </p>
              <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
                <button
                  type="button"
                  data-testid="break-done-next-session-btn"
                  onClick={() => {
                    onDismissBreak();
                    onOpenNextSessionPicker();
                  }}
                  className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#1E2554] px-4 text-sm font-semibold text-white hover:bg-[#2C3570]"
                >
                  <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                  <span>Start next session</span>
                </button>
                <button
                  type="button"
                  data-testid="break-done-close-btn"
                  onClick={() => {
                    onDismissBreak();
                    onMinimize();
                  }}
                  className="min-h-[46px] flex-1 rounded-xl border border-[#DDDAD2] bg-white px-4 text-sm font-medium text-[#454B59] hover:bg-[#F8F7F4]"
                >
                  Back to Today
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-5">
              <p
                data-testid="break-countdown-clock"
                className="font-mono text-5xl font-bold tracking-tight text-[#1E2554] tabular-nums"
              >
                {formatClockSeconds(timing.remainingSec)}
              </p>

              <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-[#EFECE6]">
                <div
                  className="h-full rounded-full bg-[#2D7A56] transition-all duration-300"
                  style={{ width: `${timing.progressPercent}%` }}
                />
              </div>

              <p className="mt-4 rounded-2xl bg-[#F8F7F4] px-4 py-3 text-xs leading-relaxed text-[#454B59]">
                Gentle suggestion: {suggestion}
              </p>

              <div className="mt-6 flex items-center justify-center gap-2.5">
                {isBreakPaused ? (
                  <button
                    type="button"
                    data-testid="resume-break-btn"
                    onClick={onResumeBreak}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#2D7A56] px-4 text-sm font-semibold text-white hover:bg-[#236345]"
                  >
                    <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                    <span>Resume break</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    data-testid="pause-break-btn"
                    onClick={onPauseBreak}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#DDDAD2] bg-[#FAF9F6] px-4 text-sm font-semibold text-[#1E2554] hover:bg-[#EFECE6]"
                  >
                    <Pause className="h-4 w-4" aria-hidden="true" />
                    <span>Pause</span>
                  </button>
                )}

                <button
                  type="button"
                  data-testid="end-break-early-btn"
                  onClick={onFinishBreakEarly}
                  className="min-h-[44px] flex-1 rounded-xl border border-[#DDDAD2] bg-white px-4 text-sm font-medium text-[#454B59] hover:bg-[#F8F7F4]"
                >
                  End break
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // --- 4. POST-REFLECTION OPTIONAL BREAK PICKER ---
  if (savedSummary) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="break-picker-heading"
        data-testid="post-session-break-picker"
        className="fixed inset-0 z-50 flex items-end justify-center bg-[#1E2554]/35 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      >
        <div className="w-full max-w-md rounded-t-3xl bg-white p-6 shadow-xl sm:rounded-3xl">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-[#2D7A56]">
                Session logged · {formatRecordedDuration(savedSummary.session.accumulatedStudySec)}
              </p>
              <h2
                id="break-picker-heading"
                className="mt-1 font-display text-xl font-bold text-[#1E2554]"
              >
                Take a short break?
              </h2>
            </div>
            <button
              type="button"
              onClick={() => {
                setSavedSummary(null);
                onMinimize();
              }}
              aria-label="Close break picker"
              className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl text-[#5A6070] hover:bg-[#F8F7F4]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <p className="mt-2 text-sm leading-relaxed text-[#5A6070]">
            Rest helps concepts settle. Step away for a few minutes without guilt, or skip straight back whenever you want.
          </p>

          <div className="mt-5 grid grid-cols-2 gap-2.5">
            {QUICK_BREAK_DURATIONS_MIN.map((mins) => (
              <button
                key={mins}
                type="button"
                data-testid={`start-break-${mins}m-btn`}
                onClick={() => handleLaunchBreak(mins)}
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-[#2D7A56]/35 bg-[#EDF7F1] px-4 text-sm font-semibold text-[#1F5C3F] hover:bg-[#E1F3E8]"
              >
                <Coffee className="h-4 w-4" aria-hidden="true" />
                <span>{mins} min break</span>
              </button>
            ))}
          </div>

          <div className="mt-3 flex items-center gap-2">
            <label htmlFor="custom-break-minutes" className="text-xs text-[#5A6070] shrink-0">
              Custom (min):
            </label>
            <input
              id="custom-break-minutes"
              type="number"
              min={MIN_CUSTOM_BREAK_MIN}
              max={MAX_CUSTOM_BREAK_MIN}
              value={customBreakInput}
              onChange={(e) => {
                setCustomBreakInput(e.target.value);
                setBreakError(null);
              }}
              placeholder="1–30"
              className="min-h-[40px] w-24 rounded-xl border border-[#DDDAD2] bg-[#FAF9F6] px-3 font-mono text-sm tabular-nums focus:border-[#4355D6] focus:bg-white focus:outline-none"
            />
            <button
              type="button"
              onClick={() => handleLaunchBreak(Number(customBreakInput))}
              className="min-h-[40px] rounded-xl border border-[#DDDAD2] bg-white px-3.5 text-xs font-semibold text-[#1E2554] hover:bg-[#F8F7F4]"
            >
              Start
            </button>
          </div>

          {breakError && (
            <p role="alert" className="mt-2 text-xs font-medium text-[#B83B4B]">
              {breakError}
            </p>
          )}

          <div className="mt-5 flex justify-end border-t border-[#EFECE6] pt-4">
            <button
              type="button"
              data-testid="skip-break-btn"
              onClick={() => {
                setSavedSummary(null);
                onMinimize();
              }}
              className="min-h-[42px] rounded-xl px-4 text-sm font-medium text-[#5A6070] hover:bg-[#F8F7F4] hover:text-[#1A1D26]"
            >
              Skip break
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
};
