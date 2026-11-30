import React, { useEffect, useState } from 'react';
import { Clock, Play, X } from 'lucide-react';
import {
  hasActiveStudySession,
  MAX_CUSTOM_SESSION_MIN,
  MIN_CUSTOM_SESSION_MIN,
  QUICK_SESSION_DURATIONS_MIN,
} from '../domain/studySession';
import type {
  SessionStartDraft,
  StudySession,
  Subject,
} from '../types/pace';

interface SessionStartModalProps {
  open: boolean;
  draft: SessionStartDraft | null;
  activeSession: StudySession | null;
  defaultDurationMin: number;
  onClose: () => void;
  onReturnToActive: () => void;
  onConfirmStart: (input: {
    origin: SessionStartDraft['origin'];
    taskId?: string;
    taskTitle?: string;
    subject?: Subject;
    topic: string;
    goal: string;
    priority?: SessionStartDraft['priority'];
    durationMin: number;
    plannedDurationSec?: number;
  }) => { ok: boolean; error?: string };
}

export const SessionStartModal: React.FC<SessionStartModalProps> = ({
  open,
  draft,
  activeSession,
  defaultDurationMin,
  onClose,
  onReturnToActive,
  onConfirmStart,
}) => {
  const [selectedDurationMin, setSelectedDurationMin] = useState<number>(defaultDurationMin);
  const [customDurationInput, setCustomDurationInput] = useState<string>('');
  const [subject, setSubject] = useState<Subject | ''>('');
  const [topic, setTopic] = useState('');
  const [goal, setGoal] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    const initialMin = draft?.durationMin ?? defaultDurationMin ?? 25;
    setSelectedDurationMin(initialMin);
    setCustomDurationInput(
      (QUICK_SESSION_DURATIONS_MIN as readonly number[]).includes(initialMin)
        ? ''
        : String(initialMin),
    );
    setSubject(draft?.subject ?? '');
    setTopic(draft?.topic ?? draft?.taskTitle ?? '');
    setGoal(draft?.goal ?? draft?.taskTitle ?? '');
    setError(null);
    setSubmitting(false);
  }, [open, draft, defaultDurationMin]);

  if (!open || !draft) return null;

  const sessionAlreadyActive = hasActiveStudySession(activeSession);
  const isLinkedTask = Boolean(draft.taskId || draft.taskTitle);

  const handleStart = (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const effectiveMin =
      customDurationInput.trim() !== ''
        ? Number(customDurationInput)
        : selectedDurationMin;

    if (
      !Number.isFinite(effectiveMin) ||
      effectiveMin < MIN_CUSTOM_SESSION_MIN ||
      effectiveMin > MAX_CUSTOM_SESSION_MIN
    ) {
      setError(
        `Choose a duration between ${MIN_CUSTOM_SESSION_MIN} and ${MAX_CUSTOM_SESSION_MIN} minutes.`,
      );
      return;
    }

    setSubmitting(true);
    setError(null);

    const res = onConfirmStart({
      origin: draft.origin,
      taskId: draft.taskId,
      taskTitle: draft.taskTitle,
      subject: subject || undefined,
      topic: topic.trim() || draft.taskTitle || 'Focused self-study',
      goal: goal.trim() || topic.trim() || draft.taskTitle || 'Steady study block',
      priority: draft.priority,
      durationMin: Math.round(effectiveMin),
      plannedDurationSec: draft.plannedDurationSec,
    });

    if (!res.ok) {
      setError(res.error ?? 'Could not start study session.');
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="session-start-title"
      data-testid="session-start-modal"
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#1E2554]/40 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
    >
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-[#4355D6]">
              Focused study session
            </p>
            <h2
              id="session-start-title"
              className="mt-0.5 font-display text-xl font-bold text-[#1E2554]"
            >
              {isLinkedTask ? 'Ready to begin?' : 'Start a calm study block'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close study session setup"
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-[#5A6070] hover:bg-[#F8F7F4]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {sessionAlreadyActive && activeSession ? (
          <div className="mt-5 rounded-2xl border border-[#D4DAFA] bg-[#EEF0FD]/60 p-4">
            <p className="text-sm font-semibold text-[#1E2554]">
              You already have a session {activeSession.state === 'PAUSED' ? 'paused' : 'in progress'}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-[#454B59]">
              {activeSession.subject ? `${activeSession.subject} · ` : ''}
              {activeSession.topic}. PACE keeps one active session at a time so your study time stays accurate.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onReturnToActive();
                }}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#1E2554] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2C3570]"
              >
                <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                <span>Return to active session</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[42px] rounded-xl border border-[#DDDAD2] bg-white px-4 py-2 text-xs font-medium text-[#454B59]"
              >
                Close
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleStart} className="mt-4 space-y-5">
            {/* Prefilled linked task summary — zero redundant questions */}
            {isLinkedTask ? (
              <div className="rounded-2xl border border-[#EFECE6] bg-[#FAF9F6] p-4">
                <p className="text-xs font-medium text-[#5A6070]">
                  {draft.subject ? `${draft.subject}` : 'Study block'}
                  {draft.priority ? ` · ${draft.priority} priority` : ''}
                </p>
                <p className="mt-1 font-display text-base font-semibold leading-snug text-[#1A1D26]">
                  {draft.taskTitle || draft.topic}
                </p>
                {draft.goal && draft.goal !== draft.taskTitle && (
                  <p className="mt-1.5 text-xs leading-relaxed text-[#5A6070]">
                    Goal: {draft.goal}
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-3.5">
                <div>
                  <span className="block text-xs font-medium text-[#454B59]">
                    Subject (optional)
                  </span>
                  <div className="mt-1.5 grid grid-cols-4 gap-2">
                    {(['', 'Physics', 'Chemistry', 'Biology'] as const).map((subj) => {
                      const active = subject === subj;
                      return (
                        <button
                          key={subj || 'general'}
                          type="button"
                          onClick={() => setSubject(subj)}
                          aria-pressed={active}
                          className={`min-h-[40px] rounded-xl border text-xs font-medium transition-colors ${
                            active
                              ? 'border-[#4355D6] bg-[#EEF0FD] text-[#1E2554]'
                              : 'border-[#E2DFD7] bg-[#FAF9F6] text-[#5A6070] hover:bg-white'
                          }`}
                        >
                          {subj || 'Any'}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="session-manual-topic"
                    className="block text-xs font-medium text-[#454B59]"
                  >
                    Chapter or focus goal (optional)
                  </label>
                  <input
                    id="session-manual-topic"
                    type="text"
                    value={topic}
                    onChange={(e) => {
                      setTopic(e.target.value);
                      setGoal(e.target.value);
                    }}
                    placeholder="e.g., NCERT Genetics revision or 15 Electrostatics PYQs"
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#DDDAD2] bg-[#FAF9F6] px-3.5 text-sm text-[#1A1D26] focus:border-[#4355D6] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>
            )}

            {/* Quick Duration Selection + Custom Duration */}
            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#454B59]">
                  Choose session length
                </span>
                <span className="text-[11px] text-[#646A7A]">
                  A timer is just a support tool
                </span>
              </div>

              <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-6">
                {QUICK_SESSION_DURATIONS_MIN.map((mins) => {
                  const active =
                    customDurationInput.trim() === '' && selectedDurationMin === mins;
                  return (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => {
                        setSelectedDurationMin(mins);
                        setCustomDurationInput('');
                        setError(null);
                      }}
                      aria-pressed={active}
                      className={`min-h-[42px] rounded-xl border font-mono text-xs font-semibold tabular-nums transition-colors ${
                        active
                          ? 'border-[#1E2554] bg-[#1E2554] text-white'
                          : 'border-[#E2DFD7] bg-[#FAF9F6] text-[#1A1D26] hover:border-[#4355D6]/50'
                      }`}
                    >
                      {mins}m
                    </button>
                  );
                })}
              </div>

              <div className="mt-3 flex items-center gap-3">
                <label
                  htmlFor="session-custom-minutes"
                  className="inline-flex items-center gap-1.5 text-xs text-[#5A6070] shrink-0"
                >
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Custom (min):</span>
                </label>
                <input
                  id="session-custom-minutes"
                  type="number"
                  min={MIN_CUSTOM_SESSION_MIN}
                  max={MAX_CUSTOM_SESSION_MIN}
                  value={customDurationInput}
                  onChange={(e) => {
                    setCustomDurationInput(e.target.value);
                    setError(null);
                  }}
                  placeholder={`${MIN_CUSTOM_SESSION_MIN}–${MAX_CUSTOM_SESSION_MIN}`}
                  className="min-h-[40px] w-28 rounded-xl border border-[#DDDAD2] bg-[#FAF9F6] px-3 font-mono text-sm tabular-nums focus:border-[#4355D6] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            {error && (
              <p role="alert" className="text-xs font-medium text-[#B83B4B]">
                {error}
              </p>
            )}

            <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[46px] rounded-xl border border-[#DDDAD2] px-4 text-sm font-medium text-[#454B59] hover:bg-[#F8F7F4]"
              >
                Not now
              </button>
              <button
                type="submit"
                disabled={submitting}
                data-testid="confirm-start-studying-btn"
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#1E2554] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#2C3570] disabled:opacity-50"
              >
                <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                <span>Start studying</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
