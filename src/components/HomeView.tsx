import React, { useState } from 'react';
import {
  ArrowRight,
  Bell,
  Check,
  Clock,
  HelpCircle,
  Mic,
  Play,
  RefreshCw,
} from 'lucide-react';
import {
  computeDailyProgress,
  evaluateProactiveCheckIn,
  formatLocalDate,
  getBacklogTasks,
  selectNextActionableTask,
} from '../domain/paceEngine';
import { SETBACK_REASON_OPTIONS } from '../domain/mentorIntelligence';
import {
  computeDailySessionSummary,
  formatRecordedDuration,
  hasActiveStudySession,
  prefillSessionFromTask,
} from '../domain/studySession';
import { isValidTaskCompletionForFold } from '../domain/foldStates';
import { Fold } from './fold/Fold';
import { useFold } from './fold/FoldController';
import type {
  CheckInKind,
  PaceAppState,
  SessionStartDraft,
  StudyTask,
  TaskStatus,
} from '../types/pace';

interface HomeViewProps {
  state: PaceAppState;
  onTalkToPace: (prefillPrompt?: string, checkIn?: { kind: CheckInKind; prompt: string }) => void;
  onOpenReplan: () => void;
  onOpenPlan: () => void;
  onUpdateTaskStatus: (taskId: string, status: TaskStatus, obstacleReason?: string) => void;
  onDismissCheckIn: (key: string) => void;
  onSnoozeReminders: (minutes: number) => void;
  onStartStudySession: (draft: SessionStartDraft) => void;
  onOpenActiveSession: () => void;
}

const TASK_TYPE_LABEL: Record<StudyTask['type'], string> = {
  learn: 'Learning',
  practice: 'Practice',
  revision: 'Revision',
  mock_review: 'Mock Review',
};

export const HomeView: React.FC<HomeViewProps> = ({
  state,
  onTalkToPace,
  onOpenReplan,
  onOpenPlan,
  onUpdateTaskStatus,
  onDismissCheckIn,
  onSnoozeReminders,
  onStartStudySession,
  onOpenActiveSession,
}) => {
  const [simulatedCheckIn, setSimulatedCheckIn] = useState(false);
  const [partialReasonTaskId, setPartialReasonTaskId] = useState<string | null>(null);
  const { foldState, triggerEncouragement } = useFold();

  const handleTaskStatusChange = (
    task: StudyTask,
    nextStatus: TaskStatus,
    obstacleReason?: string,
  ) => {
    onUpdateTaskStatus(task.id, nextStatus, obstacleReason);
    if (isValidTaskCompletionForFold(task.status, nextStatus)) {
      triggerEncouragement('task_completed');
    }
  };

  const now = new Date();
  const nowMs = now.getTime();
  const todayStr = formatLocalDate(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const progress = computeDailyProgress(state.tasks, todayStr);
  const dailySessionSummary = computeDailySessionSummary(state.sessionHistory, todayStr);
  const nextTask = selectNextActionableTask(state.tasks, todayStr);
  const backlogTasks = getBacklogTasks(state.tasks, todayStr);
  const todayTasks = state.tasks.filter(
    (t) => t.date === todayStr && t.status !== 'deferred',
  );
  const isSnoozed =
    typeof state.checkInPrefs.snoozedUntilMs === 'number' &&
    nowMs < state.checkInPrefs.snoozedUntilMs;
  const remindersMuted =
    !state.checkInPrefs.enabled || state.checkInPrefs.frequency === 'off' || isSnoozed;

  const scheduledCheckIn = remindersMuted
    ? null
    : evaluateProactiveCheckIn(
        state.checkInPrefs,
        state.tasks,
        todayStr,
        nowMinutes,
        state.completedCheckInsToday,
      );
  const sessionActiveNow = hasActiveStudySession(state.activeSession);

  const activeCheckIn =
    scheduledCheckIn ??
    (simulatedCheckIn
      ? {
          kind: 'followup' as CheckInKind,
          key: `${todayStr}:preview`,
          scheduledTime: 'Now (in-app check-in)',
          title: 'PACE Task Follow-up',
          prompt: nextTask
            ? `We planned "${nextTask.title}" (${nextTask.durationMin} min). How did starting go — ready, stuck, or need a smaller first step?`
            : `Quick check-in on today's ${progress.completedMinutes} mins studied. Want to plan your next short block?`,
        }
      : null);

  const greetingHour = now.getHours();
  const greeting =
    greetingHour < 12
      ? 'Good morning'
      : greetingHour < 17
        ? 'Good afternoon'
        : 'Good evening';

  // Progress ring math
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset =
    circumference - (progress.completionPercent / 100) * circumference;

  return (
    <div className="mx-auto max-w-6xl px-4 pb-28 pt-5 sm:px-6 md:pb-12 md:pt-8">
      {/* Calm Header Greeting + Quiet Identity Companion */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-center gap-3.5">
          <Fold state={foldState} size="sm" testId="home-fold" />
          <div className="min-w-0">
            <p className="text-sm text-[#5A6070]">
              {greeting}, {state.profile.name || 'Aspirant'} · {state.profile.exam}
            </p>
            <h1 className="mt-0.5 font-display text-2xl font-bold tracking-tight text-[#1E2554] sm:text-3xl">
              Today’s mission
            </h1>
          </div>
        </div>
        <div className="flex items-center gap-3 text-xs text-[#646A7A] tabular-nums">
          <span>{progress.completedCount} of {progress.totalCount} tasks done</span>
          <span aria-hidden="true">·</span>
          <span>{progress.completedMinutes} / {progress.plannedMinutes} min</span>
        </div>
      </div>

      {/* Proactive Check-in Surface (honest in-app check-in respecting quiet hours) */}
      {activeCheckIn && (
        <section
          aria-label="Proactive check-in from PACE"
          className="mt-5 rounded-3xl border border-[#D4DAFA] bg-[#EEF0FD]/70 p-5"
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold text-[#4355D6]">
                {activeCheckIn.title} · {activeCheckIn.scheduledTime}
              </p>
              <p className="mt-1.5 text-sm leading-relaxed text-[#1E2554]">
                {activeCheckIn.prompt}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  if (scheduledCheckIn) onDismissCheckIn(scheduledCheckIn.key);
                  setSimulatedCheckIn(false);
                  onTalkToPace(undefined, {
                    kind: activeCheckIn.kind,
                    prompt: activeCheckIn.prompt,
                  });
                }}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#4355D6] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#3746BC]"
              >
                <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Respond to PACE</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onSnoozeReminders(120);
                  setSimulatedCheckIn(false);
                }}
                className="min-h-[42px] rounded-xl border border-[#C9D0F5] bg-white px-3.5 py-2 text-xs font-medium text-[#454B59] hover:bg-[#F8F7F4]"
              >
                Snooze 2h
              </button>
              <button
                type="button"
                onClick={() => {
                  if (scheduledCheckIn) onDismissCheckIn(scheduledCheckIn.key);
                  setSimulatedCheckIn(false);
                }}
                className="min-h-[42px] rounded-xl border border-[#C9D0F5] bg-white px-3.5 py-2 text-xs font-medium text-[#454B59] hover:bg-[#F8F7F4]"
              >
                Later
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Prominent mobile-first voice entry above the fold (< lg) */}
      <div className="mt-4 lg:hidden">
        <button
          type="button"
          onClick={() => onTalkToPace()}
          className="flex min-h-[52px] w-full items-center justify-between rounded-2xl bg-[#1E2554] px-4 py-3 text-left text-white shadow-sm transition-transform active:scale-[0.99]"
        >
          <span className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#4355D6] text-white">
              <Mic className="h-4 w-4" aria-hidden="true" />
            </span>
            <span>
              <span className="block font-display text-sm font-semibold">
                Talk to PACE
              </span>
              <span className="block text-xs text-[#C6CFF8]">
                Speak in Hinglish, Hindi, or English
              </span>
            </span>
          </span>
          <ArrowRight className="h-4 w-4 text-[#C6CFF8]" aria-hidden="true" />
        </button>
      </div>

      {/* Primary 2-Column Responsive Workspace */}
      <div className="mt-5 grid grid-cols-1 gap-6 lg:mt-6 lg:grid-cols-12">
        {/* Main Focus Column */}
        <div className="space-y-6 lg:col-span-7">
          {/* Focal Anchor: Next Realistic Commitment */}
          <section
            aria-label="Next study commitment"
            className="rounded-3xl border border-[#E7E5E0] bg-white p-5 sm:p-6"
          >
            <div className="flex items-center justify-between gap-4">
              <h2 className="font-display text-sm font-semibold text-[#4355D6]">
                Next agreed step
              </h2>
              {nextTask?.scheduledSlot && (
                <span className="text-xs text-[#646A7A] tabular-nums">
                  {nextTask.scheduledSlot}
                </span>
              )}
            </div>

            {nextTask ? (
              <div className="mt-3">
                <h3 className="font-display text-xl font-semibold leading-snug text-[#1A1D26]">
                  {nextTask.title}
                </h3>
                <p className="mt-1.5 text-xs text-[#5A6070] tabular-nums">
                  {nextTask.subject} · {TASK_TYPE_LABEL[nextTask.type]} · {nextTask.durationMin} min ·{' '}
                  {nextTask.priority === 'high'
                    ? 'High priority'
                    : nextTask.priority === 'medium'
                      ? 'Medium priority'
                      : 'Flexible'}
                </p>

                {nextTask.notes && (
                  <p className="mt-3 rounded-2xl bg-[#F8F7F4] px-4 py-3 text-sm leading-relaxed text-[#454B59]">
                    {nextTask.notes}
                  </p>
                )}

                <div className="mt-5 flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    data-testid="home-start-session-btn"
                    onClick={() => {
                      if (sessionActiveNow && state.activeSession?.taskId === nextTask.id) {
                        onOpenActiveSession();
                      } else {
                        onStartStudySession(prefillSessionFromTask(nextTask, 'home'));
                      }
                    }}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#1E2554] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#2C3570]"
                  >
                    <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                    <span>
                      {sessionActiveNow && state.activeSession?.taskId === nextTask.id
                        ? 'Return to session'
                        : 'Start session'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleTaskStatusChange(nextTask, 'completed')}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#DDDAD2] bg-white px-3.5 py-2 text-sm font-medium text-[#1A1D26] hover:bg-[#F8F7F4]"
                  >
                    <Check className="h-4 w-4 text-[#2D7A56]" aria-hidden="true" />
                    <span>Mark done</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onUpdateTaskStatus(nextTask.id, 'partial');
                      setPartialReasonTaskId(nextTask.id);
                    }}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#DDDAD2] bg-white px-3.5 py-2 text-sm font-medium text-[#454B59] hover:bg-[#F8F7F4]"
                  >
                    <Clock className="h-4 w-4 text-[#B4690E]" aria-hidden="true" />
                    <span>Partial</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onTalkToPace(
                        `Main "${nextTask.title}" start karne mein atak raha hoon. Help me break it down.`,
                      )
                    }
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#DDDAD2] bg-white px-3.5 py-2 text-sm font-medium text-[#4355D6] hover:bg-[#EEF0FD]/50"
                  >
                    <HelpCircle className="h-4 w-4" aria-hidden="true" />
                    <span>Stuck on this</span>
                  </button>
                </div>

                {partialReasonTaskId === nextTask.id && (
                  <div className="mt-3 rounded-2xl border border-[#EFECE6] bg-[#FAF9F6] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-[#5A6070]">
                        Optional: what slowed this down?
                      </span>
                      <button
                        type="button"
                        onClick={() => setPartialReasonTaskId(null)}
                        className="text-xs font-medium text-[#646A7A] hover:text-[#1A1D26]"
                      >
                        Skip
                      </button>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {SETBACK_REASON_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            onUpdateTaskStatus(nextTask.id, 'partial', opt.label);
                            setPartialReasonTaskId(null);
                          }}
                          className="min-h-[32px] rounded-lg border border-[#E2DFD7] bg-white px-2.5 text-xs text-[#383E4C] hover:border-[#4355D6]/50 hover:bg-[#EEF0FD]/50"
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-4">
                <p className="text-base font-medium text-[#1A1D26]">
                  You’ve wrapped up today’s planned commitments.
                </p>
                <p className="mt-1 text-sm text-[#5A6070]">
                  Protect your rest, or do a quick 2-minute evening reflection with PACE.
                </p>
                <div className="mt-4 flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={() =>
                      onTalkToPace('Aaj ke planned tasks ho gaye. Chalo quick evening reflection karte hain.')
                    }
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#4355D6] px-4 py-2 text-sm font-semibold text-white hover:bg-[#3746BC]"
                  >
                    <span>Reflect with PACE</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    data-testid="home-manual-session-btn"
                    onClick={() =>
                      onStartStudySession({
                        origin: 'manual',
                        durationMin: state.sessionPrefs.defaultDurationMin,
                      })
                    }
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#DDDAD2] bg-white px-4 py-2 text-sm font-medium text-[#1E2554] hover:bg-[#F8F7F4]"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                    <span>Start open session</span>
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Today's Remaining Plan List */}
          <section
            aria-label="Today's study tasks"
            className="rounded-3xl border border-[#E7E5E0] bg-white p-5 sm:p-6"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-[#1A1D26]">
                Today’s plan
              </h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="home-open-study-session-btn"
                  onClick={() =>
                    onStartStudySession({
                      origin: 'manual',
                      durationMin: state.sessionPrefs.defaultDurationMin,
                    })
                  }
                  className="min-h-[36px] rounded-lg px-2 text-xs font-medium text-[#5A6070] hover:bg-[#F8F7F4] hover:text-[#1E2554]"
                >
                  + Open session
                </button>
                <button
                  type="button"
                  onClick={onOpenPlan}
                  className="text-xs font-medium text-[#4355D6] hover:text-[#3746BC] min-h-[36px] px-1"
                >
                  Full 3-day plan
                </button>
              </div>
            </div>

            {todayTasks.length === 0 ? (
              <p className="mt-4 text-sm text-[#5A6070]">
                No tasks scheduled for today yet. Talk to PACE or add a realistic session in Study Plan.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-[#EFECE6]">
                {todayTasks.map((task) => {
                  const isDone = task.status === 'completed';
                  const isPartial = task.status === 'partial';
                  return (
                    <li
                      key={task.id}
                      className="flex items-center justify-between gap-3 py-3.5"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          handleTaskStatusChange(task, isDone ? 'pending' : 'completed')
                        }
                        aria-label={`Mark "${task.title}" as ${isDone ? 'pending' : 'completed'}`}
                        className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl hover:bg-[#F8F7F4]"
                      >
                        <span
                          className={`flex h-6 w-6 items-center justify-center rounded-full border transition-colors ${
                            isDone
                              ? 'border-[#2D7A56] bg-[#2D7A56] text-white'
                              : isPartial
                                ? 'border-[#B4690E] bg-[#FEF6E8] text-[#B4690E]'
                                : 'border-[#CFCBC2] bg-white'
                          }`}
                        >
                          {isDone && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                          {isPartial && <span className="h-2 w-2 rounded-full bg-[#B4690E]" />}
                        </span>
                      </button>

                      <div className="min-w-0 flex-1">
                        <p
                          className={`text-sm font-medium leading-snug ${
                            isDone ? 'text-[#7E8494] line-through' : 'text-[#1A1D26]'
                          }`}
                        >
                          {task.title}
                        </p>
                        <p className="mt-0.5 text-xs text-[#646A7A] tabular-nums">
                          {task.subject} · {TASK_TYPE_LABEL[task.type]} · {task.durationMin} min
                          {isPartial ? ' · Partial' : task.status === 'in_progress' ? ' · In progress' : ''}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>

        {/* Right Companion Column: Talk to PACE + Progress + Backlog Recovery */}
        <div className="space-y-6 lg:col-span-5">
          {/* Prominent Voice-First Mentor Invitation Card */}
          <section
            aria-label="Talk to PACE voice mentor"
            className="rounded-3xl bg-[#1E2554] p-6 text-white"
          >
            <p className="text-xs font-medium text-[#B9C4FF]">
              Voice-first mentor · {state.profile.language === 'hindi' ? 'हिंदी' : state.profile.language === 'english' ? 'English' : 'Hinglish'}
            </p>
            <h2 className="mt-2 font-display text-xl font-bold leading-snug">
              Stuck, distracted, or unsure what to study next?
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#D8DEF8]">
              Tell PACE honestly how today is going. No judgement — just a clear next step.
            </p>
            <button
              type="button"
              onClick={() => onTalkToPace()}
              className="mt-5 flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-2xl bg-white px-5 py-3 text-sm font-semibold text-[#1E2554] transition-transform active:scale-[0.98] hover:bg-[#EEF0FD]"
            >
              <Mic className="h-5 w-5 text-[#4355D6]" aria-hidden="true" />
              <span>Talk to PACE</span>
            </button>

            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  onTalkToPace('Aaj focus nahi ban raha, 2 ghante scroll kar diya. Kya karoon?')
                }
                className="min-h-[38px] rounded-xl bg-white/10 px-3 py-1.5 text-xs text-[#E8ECFF] transition-colors hover:bg-white/18"
              >
                “Got distracted today”
              </button>
              <button
                type="button"
                onClick={() =>
                  onTalkToPace('What should I study next for the next 45 minutes?')
                }
                className="min-h-[38px] rounded-xl bg-white/10 px-3 py-1.5 text-xs text-[#E8ECFF] transition-colors hover:bg-white/18"
              >
                “What next?”
              </button>
            </div>
          </section>

          {/* Daily Rhythm Progress Card */}
          <section
            aria-label="Today's progress summary"
            className="rounded-3xl border border-[#E7E5E0] bg-white p-5 sm:p-6"
          >
            <div className="flex items-center gap-5">
              <div className="relative flex h-20 w-20 shrink-0 items-center justify-center">
                <svg className="h-20 w-20 -rotate-90" viewBox="0 0 80 80" aria-hidden="true">
                  <circle
                    cx="40"
                    cy="40"
                    r={radius}
                    fill="none"
                    stroke="#ECEAE4"
                    strokeWidth="7"
                  />
                  <circle
                    cx="40"
                    cy="40"
                    r={radius}
                    fill="none"
                    stroke="#4355D6"
                    strokeWidth="7"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={strokeDashoffset}
                    className="transition-all duration-300"
                  />
                </svg>
                <span className="absolute font-mono text-base font-semibold text-[#1E2554] tabular-nums">
                  {progress.completionPercent}%
                </span>
              </div>

              <div className="min-w-0 flex-1">
                <h2 className="font-display text-base font-semibold text-[#1A1D26]">
                  Today’s pace
                </h2>
                <p className="mt-1 text-sm text-[#5A6070] tabular-nums">
                  {progress.completedMinutes} mins completed of {progress.plannedMinutes} mins planned
                </p>
                <p className="mt-1 text-xs text-[#646A7A] tabular-nums">
                  {progress.completedCount} done · {progress.partialCount} partial · {progress.pendingCount} remaining
                </p>
                <p
                  data-testid="home-recorded-study-summary"
                  className="mt-1.5 text-xs font-medium text-[#1E2554] tabular-nums"
                >
                  Recorded study today: {formatRecordedDuration(dailySessionSummary.recordedSeconds)}
                  {dailySessionSummary.sessionCount > 0
                    ? ` (${dailySessionSummary.sessionCount} session${dailySessionSummary.sessionCount > 1 ? 's' : ''})`
                    : ''}
                </p>
              </div>
            </div>
          </section>

          {/* Backlog Recovery Shortcut + On-Demand Check-In Trigger */}
          <section
            aria-label="Recovery and check-in actions"
            className="rounded-3xl border border-[#E7E5E0] bg-white p-5 sm:p-6"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-semibold text-[#1A1D26]">
                  Behind schedule?
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-[#5A6070]">
                  {backlogTasks.length > 0
                    ? `You have ${backlogTasks.length} pending item${backlogTasks.length > 1 ? 's' : ''} from earlier days. Don’t stack everything onto today — let PACE reprioritize realistically.`
                    : 'Whenever your day changes or backlog builds up, PACE reorganizes priorities and explains every trade-off.'}
                </p>
              </div>
            </div>

            <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                onClick={onOpenReplan}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border border-[#4355D6] bg-[#EEF0FD]/60 px-4 py-2.5 text-sm font-semibold text-[#1E2554] transition-colors hover:bg-[#EEF0FD]"
              >
                <RefreshCw className="h-4 w-4 text-[#4355D6]" aria-hidden="true" />
                <span>Replan my preparation</span>
              </button>

              {!activeCheckIn && (
                <button
                  type="button"
                  onClick={() => setSimulatedCheckIn(true)}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#DDDAD2] bg-white px-4 py-2.5 text-xs font-medium text-[#454B59] hover:bg-[#F8F7F4]"
                >
                  <Bell className="h-4 w-4 text-[#646A7A]" aria-hidden="true" />
                  <span>Preview check-in</span>
                </button>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
