import { formatLocalDate, isWithinQuietHours } from './paceEngine.ts';
import type {
  BreakSession,
  BreakState,
  CheckInPreferences,
  SessionStartDraft,
  StudySession,
  StudySessionOrigin,
  StudySessionOutcome,
  StudySessionRecord,
  StudySessionState,
  StudyTask,
  Subject,
  TaskPriority,
} from '../types/pace.ts';

export const QUICK_SESSION_DURATIONS_MIN = [10, 20, 25, 35, 45, 60] as const;
export const QUICK_BREAK_DURATIONS_MIN = [5, 10] as const;

export const MIN_CUSTOM_SESSION_MIN = 5;
export const MAX_CUSTOM_SESSION_MIN = 120;
export const MIN_CUSTOM_BREAK_MIN = 1;
export const MAX_CUSTOM_BREAK_MIN = 30;
export const SESSION_START_DEBOUNCE_MS = 400;

export const BREAK_SUGGESTIONS: readonly string[] = [
  'Rest your eyes away from the screen for a minute.',
  'Drink a glass of water and relax your shoulders.',
  'Stand up, stretch gently, or walk around the room.',
  'Step away from your desk — let the concepts settle naturally.',
];

const VALID_SESSION_TRANSITIONS: Record<StudySessionState, readonly StudySessionState[]> = {
  READY: ['RUNNING', 'CANCELLED'],
  RUNNING: ['PAUSED', 'COMPLETED', 'CANCELLED'],
  PAUSED: ['RUNNING', 'COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

const VALID_BREAK_TRANSITIONS: Record<BreakState, readonly BreakState[]> = {
  READY: ['RUNNING', 'COMPLETED'],
  RUNNING: ['PAUSED', 'COMPLETED'],
  PAUSED: ['RUNNING', 'COMPLETED'],
  COMPLETED: [],
};

export function isValidStudySessionTransition(
  from: StudySessionState,
  to: StudySessionState,
): boolean {
  return VALID_SESSION_TRANSITIONS[from].includes(to);
}

export function isValidBreakTransition(from: BreakState, to: BreakState): boolean {
  return VALID_BREAK_TRANSITIONS[from].includes(to);
}

export function hasActiveStudySession(session: StudySession | null | undefined): boolean {
  return Boolean(session && (session.state === 'RUNNING' || session.state === 'PAUSED'));
}

export function hasUnfinishedBreak(brk: BreakSession | null | undefined): boolean {
  return Boolean(brk && (brk.state === 'RUNNING' || brk.state === 'PAUSED'));
}

export function canAcceptSessionStartTap(
  lastTapMs: number | null,
  nowMs: number,
): boolean {
  if (lastTapMs === null) return true;
  return nowMs - lastTapMs >= SESSION_START_DEBOUNCE_MS;
}

export function clampSessionMinutes(rawMinutes: number): number {
  if (!Number.isFinite(rawMinutes)) return 25;
  return Math.min(MAX_CUSTOM_SESSION_MIN, Math.max(MIN_CUSTOM_SESSION_MIN, Math.round(rawMinutes)));
}

export function clampBreakMinutes(rawMinutes: number): number {
  if (!Number.isFinite(rawMinutes)) return 5;
  return Math.min(MAX_CUSTOM_BREAK_MIN, Math.max(MIN_CUSTOM_BREAK_MIN, Math.round(rawMinutes)));
}

export function prefillSessionFromTask(
  task: StudyTask,
  origin: StudySessionOrigin,
): SessionStartDraft {
  return {
    origin,
    taskId: task.id,
    taskTitle: task.title,
    subject: task.subject,
    topic: task.chapter?.trim() || task.title,
    goal: task.notes?.trim() || task.title,
    priority: task.priority,
    durationMin: clampSessionMinutes(task.durationMin),
  };
}

export interface CreateSessionInput {
  id?: string;
  taskId?: string;
  taskTitle?: string;
  subject?: Subject;
  topic?: string;
  goal?: string;
  priority?: TaskPriority;
  durationMin?: number;
  /** Explicit planned duration in seconds (supports sub-minute automated verification without fake UI) */
  plannedDurationSec?: number;
  origin: StudySessionOrigin;
}

export type SessionActionResult =
  | { ok: true; session: StudySession }
  | { ok: false; error: string };

export function createReadyStudySession(
  input: CreateSessionInput,
  nowMs: number,
  existingActiveSession: StudySession | null,
): SessionActionResult {
  if (hasActiveStudySession(existingActiveSession)) {
    return {
      ok: false,
      error: 'A study session is already active. Resume or end it before starting a new one.',
    };
  }

  let plannedDurationSec: number;
  if (typeof input.plannedDurationSec === 'number') {
    if (!Number.isFinite(input.plannedDurationSec) || input.plannedDurationSec < 1) {
      return { ok: false, error: 'Choose a valid session duration.' };
    }
    plannedDurationSec = Math.min(MAX_CUSTOM_SESSION_MIN * 60, Math.round(input.plannedDurationSec));
  } else {
    const rawMin = Number(input.durationMin);
    if (!Number.isFinite(rawMin) || rawMin < MIN_CUSTOM_SESSION_MIN || rawMin > MAX_CUSTOM_SESSION_MIN) {
      return {
        ok: false,
        error: `Session duration should be between ${MIN_CUSTOM_SESSION_MIN} and ${MAX_CUSTOM_SESSION_MIN} minutes.`,
      };
    }
    plannedDurationSec = Math.round(rawMin) * 60;
  }

  const cleanTopic = (input.topic || input.taskTitle || 'Focused self-study').trim();
  const cleanGoal = (input.goal || input.taskTitle || cleanTopic || 'Steady focus block').trim();

  const session: StudySession = {
    id: input.id || `session-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
    taskId: input.taskId,
    taskTitle: input.taskTitle?.trim() || undefined,
    subject: input.subject,
    topic: cleanTopic,
    goal: cleanGoal,
    priority: input.priority,
    plannedDurationSec,
    state: 'READY',
    origin: input.origin,
    createdAtMs: nowMs,
    accumulatedStudySec: 0,
    accumulatedPauseSec: 0,
    completionNotified: false,
  };

  return { ok: true, session };
}

export function startStudySession(
  session: StudySession,
  nowMs: number,
): SessionActionResult {
  if (!isValidStudySessionTransition(session.state, 'RUNNING')) {
    return {
      ok: false,
      error: `Cannot start a study session from state ${session.state}.`,
    };
  }

  return {
    ok: true,
    session: {
      ...session,
      state: 'RUNNING',
      startedAtMs: session.startedAtMs ?? nowMs,
      lastResumedAtMs: nowMs,
      pausedAtMs: undefined,
    },
  };
}

export interface SessionTimingSnapshot {
  elapsedSec: number;
  remainingSec: number;
  pauseSec: number;
  progressPercent: number;
  isTimerDone: boolean;
}

export function computeSessionTiming(
  session: StudySession,
  nowMs: number,
): SessionTimingSnapshot {
  const planned = Math.max(1, session.plannedDurationSec);
  let elapsedSec = Math.max(0, session.accumulatedStudySec);
  let pauseSec = Math.max(0, session.accumulatedPauseSec);

  if (session.state === 'RUNNING') {
    const anchor = session.lastResumedAtMs ?? session.startedAtMs ?? nowMs;
    const deltaSec = Math.max(0, (nowMs - anchor) / 1000);
    elapsedSec = Math.min(planned, elapsedSec + deltaSec);
  } else if (session.state === 'PAUSED') {
    elapsedSec = Math.min(planned, elapsedSec);
    if (typeof session.pausedAtMs === 'number') {
      pauseSec += Math.max(0, (nowMs - session.pausedAtMs) / 1000);
    }
  } else {
    elapsedSec = Math.min(planned, elapsedSec);
  }

  const remainingSec = Math.max(0, planned - elapsedSec);
  const progressPercent = Math.min(100, Math.max(0, Math.round((elapsedSec / planned) * 100)));
  const isTimerDone = session.state === 'RUNNING' && remainingSec <= 0;

  return {
    elapsedSec,
    remainingSec,
    pauseSec,
    progressPercent,
    isTimerDone,
  };
}

export function pauseStudySession(
  session: StudySession,
  nowMs: number,
): SessionActionResult {
  if (!isValidStudySessionTransition(session.state, 'PAUSED')) {
    return {
      ok: false,
      error: `Cannot pause a study session from state ${session.state}.`,
    };
  }

  const timing = computeSessionTiming(session, nowMs);
  if (timing.remainingSec <= 0) {
    // Timer already finished before pause was pressed — complete accurately instead of pausing at 0
    const reconciled = reconcileSessionWithNow(session, nowMs);
    return { ok: true, session: reconciled.session };
  }

  return {
    ok: true,
    session: {
      ...session,
      state: 'PAUSED',
      accumulatedStudySec: timing.elapsedSec,
      lastResumedAtMs: undefined,
      pausedAtMs: nowMs,
    },
  };
}

export function resumeStudySession(
  session: StudySession,
  nowMs: number,
): SessionActionResult {
  if (session.state !== 'PAUSED' || !isValidStudySessionTransition(session.state, 'RUNNING')) {
    return {
      ok: false,
      error: `Cannot resume a study session from state ${session.state}.`,
    };
  }

  const pauseDeltaSec =
    typeof session.pausedAtMs === 'number'
      ? Math.max(0, (nowMs - session.pausedAtMs) / 1000)
      : 0;

  return {
    ok: true,
    session: {
      ...session,
      state: 'RUNNING',
      accumulatedPauseSec: session.accumulatedPauseSec + pauseDeltaSec,
      pausedAtMs: undefined,
      lastResumedAtMs: nowMs,
    },
  };
}

/**
 * Reconciles a RUNNING session against real wall-clock timestamps.
 * Used on every tick, on `visibilitychange`, and on reload hydration.
 * Transitions to COMPLETED at most once and never invents elapsed time beyond plannedDurationSec.
 */
export function reconcileSessionWithNow(
  session: StudySession,
  nowMs: number,
): { session: StudySession; justCompleted: boolean } {
  if (session.state !== 'RUNNING') {
    return { session, justCompleted: false };
  }

  const timing = computeSessionTiming(session, nowMs);
  if (!timing.isTimerDone) {
    return { session, justCompleted: false };
  }

  const anchor = session.lastResumedAtMs ?? session.startedAtMs ?? nowMs;
  const remainingBeforeSegment = Math.max(0, session.plannedDurationSec - session.accumulatedStudySec);
  const exactCompletionMs = Math.min(
    nowMs,
    Math.round(anchor + remainingBeforeSegment * 1000),
  );

  return {
    justCompleted: true,
    session: {
      ...session,
      state: 'COMPLETED',
      accumulatedStudySec: session.plannedDurationSec,
      lastResumedAtMs: undefined,
      pausedAtMs: undefined,
      endedAtMs: exactCompletionMs,
      endedEarly: false,
    },
  };
}

export function endSessionEarly(
  session: StudySession,
  nowMs: number,
): SessionActionResult {
  if (!isValidStudySessionTransition(session.state, 'COMPLETED')) {
    return {
      ok: false,
      error: `Cannot end a study session from state ${session.state}.`,
    };
  }

  const timing = computeSessionTiming(session, nowMs);
  const reachedPlannedEnd = timing.remainingSec <= 0;

  return {
    ok: true,
    session: {
      ...session,
      state: 'COMPLETED',
      accumulatedStudySec: timing.elapsedSec,
      accumulatedPauseSec: timing.pauseSec,
      lastResumedAtMs: undefined,
      pausedAtMs: undefined,
      endedAtMs: nowMs,
      endedEarly: !reachedPlannedEnd,
    },
  };
}

export function cancelStudySession(
  session: StudySession,
  nowMs: number,
): SessionActionResult {
  if (!isValidStudySessionTransition(session.state, 'CANCELLED')) {
    return {
      ok: false,
      error: `Cannot cancel a study session from state ${session.state}.`,
    };
  }

  const timing = computeSessionTiming(session, nowMs);

  return {
    ok: true,
    session: {
      ...session,
      state: 'CANCELLED',
      accumulatedStudySec: timing.elapsedSec,
      accumulatedPauseSec: timing.pauseSec,
      lastResumedAtMs: undefined,
      pausedAtMs: undefined,
      endedAtMs: nowMs,
    },
  };
}

export interface FinalizeOutcomeInput {
  outcome: StudySessionOutcome;
  reflection?: string;
  /** Must be explicitly true for 'finished' to mark a linked task completed */
  confirmTaskCompleted?: boolean;
  nowMs: number;
  linkedTask?: StudyTask | null;
}

export interface FinalizeOutcomeResult {
  record: StudySessionRecord;
  history: StudySessionRecord[];
  taskPatch: Partial<StudyTask> | null;
}

/**
 * Records a completed study session outcome idempotently (deduplicated by session ID)
 * and computes the safe, honest linked-task update.
 * Rejects CANCELLED or non-COMPLETED sessions so cancelled sessions are never recorded as completed.
 */
export function finalizeCompletedSessionOutcome(
  session: StudySession,
  existingHistory: StudySessionRecord[],
  input: FinalizeOutcomeInput,
): { ok: true; result: FinalizeOutcomeResult } | { ok: false; error: string } {
  if (session.state !== 'COMPLETED') {
    return {
      ok: false,
      error: 'Only completed study sessions can be recorded with a reflection outcome.',
    };
  }

  const endedAtMs = session.endedAtMs ?? input.nowMs;
  const dateStr = formatLocalDate(new Date(endedAtMs));
  const cleanReflection = input.reflection?.trim() || undefined;
  const actualStudySec = Math.max(0, Math.round(session.accumulatedStudySec));
  const pauseDurationSec = Math.max(0, Math.round(session.accumulatedPauseSec));

  const record: StudySessionRecord = {
    id: session.id,
    date: dateStr,
    taskId: session.taskId,
    taskTitle: session.taskTitle,
    subject: session.subject,
    topic: session.topic,
    goal: session.goal,
    origin: session.origin,
    plannedDurationSec: session.plannedDurationSec,
    actualStudySec,
    pauseDurationSec,
    status: session.endedEarly ? 'ended_early' : 'completed',
    outcome: input.outcome,
    reflection: cleanReflection,
    startedAtMs: session.startedAtMs,
    endedAtMs,
  };

  // Deduplicate by session ID so double-submits never create duplicate history entries
  const existingIdx = existingHistory.findIndex((r) => r.id === record.id);
  const history =
    existingIdx >= 0
      ? existingHistory.map((r, idx) => (idx === existingIdx ? record : r))
      : [record, ...existingHistory];

  let taskPatch: Partial<StudyTask> | null = null;
  if (session.taskId && input.linkedTask) {
    const recordedMin = Math.round(actualStudySec / 60);
    const prevCompleted = input.linkedTask.completedMin ?? 0;
    const accumulatedMin = Math.min(
      input.linkedTask.durationMin,
      prevCompleted + Math.max(actualStudySec > 0 ? 1 : 0, recordedMin),
    );

    if (input.outcome === 'finished') {
      if (input.confirmTaskCompleted === true) {
        taskPatch = {
          status: 'completed',
          completedMin: input.linkedTask.durationMin,
        };
      } else {
        // Session finished, but student did NOT confirm the full task is finished
        taskPatch = {
          status: input.linkedTask.status === 'completed' ? 'completed' : 'partial',
          completedMin: accumulatedMin,
        };
      }
    } else if (input.outcome === 'partial') {
      taskPatch = {
        status: 'partial',
        completedMin: accumulatedMin,
        ...(cleanReflection ? { obstacleReason: cleanReflection } : {}),
      };
    } else if (input.outcome === 'struggling') {
      taskPatch = {
        status: actualStudySec >= 60 ? 'partial' : 'in_progress',
        completedMin: accumulatedMin,
        obstacleReason: cleanReflection || 'Found concept or questions challenging during study session',
      };
    } else if (input.outcome === 'interrupted') {
      // Zero shame / zero punishment — preserve honest progress without auto-deferring
      taskPatch = {
        status: actualStudySec >= 60 ? 'partial' : 'pending',
        completedMin: accumulatedMin,
        ...(cleanReflection ? { obstacleReason: cleanReflection } : {}),
      };
    }
  }

  return {
    ok: true,
    result: { record, history, taskPatch },
  };
}

// --- Break Lifecycle ---

export type BreakActionResult =
  | { ok: true; breakSession: BreakSession }
  | { ok: false; error: string };

export function createBreakSession(
  plannedDurationSec: number,
  nowMs: number,
  id?: string,
): BreakActionResult {
  if (!Number.isFinite(plannedDurationSec) || plannedDurationSec < 1) {
    return { ok: false, error: 'Choose a valid break duration.' };
  }
  const clampedSec = Math.min(MAX_CUSTOM_BREAK_MIN * 60, Math.round(plannedDurationSec));
  return {
    ok: true,
    breakSession: {
      id: id || `break-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
      state: 'READY',
      plannedDurationSec: clampedSec,
      createdAtMs: nowMs,
      accumulatedSec: 0,
      completionNotified: false,
    },
  };
}

export function startBreakSession(
  brk: BreakSession,
  nowMs: number,
): BreakActionResult {
  if (!isValidBreakTransition(brk.state, 'RUNNING')) {
    return { ok: false, error: `Cannot start break from state ${brk.state}.` };
  }
  return {
    ok: true,
    breakSession: {
      ...brk,
      state: 'RUNNING',
      startedAtMs: brk.startedAtMs ?? nowMs,
      lastResumedAtMs: nowMs,
      pausedAtMs: undefined,
    },
  };
}

export function computeBreakTiming(
  brk: BreakSession,
  nowMs: number,
): { elapsedSec: number; remainingSec: number; progressPercent: number; isTimerDone: boolean } {
  const planned = Math.max(1, brk.plannedDurationSec);
  let elapsedSec = Math.max(0, brk.accumulatedSec);
  if (brk.state === 'RUNNING') {
    const anchor = brk.lastResumedAtMs ?? brk.startedAtMs ?? nowMs;
    elapsedSec = Math.min(planned, elapsedSec + Math.max(0, (nowMs - anchor) / 1000));
  } else {
    elapsedSec = Math.min(planned, elapsedSec);
  }
  const remainingSec = Math.max(0, planned - elapsedSec);
  const progressPercent = Math.min(100, Math.max(0, Math.round((elapsedSec / planned) * 100)));
  return {
    elapsedSec,
    remainingSec,
    progressPercent,
    isTimerDone: brk.state === 'RUNNING' && remainingSec <= 0,
  };
}

export function pauseBreakSession(
  brk: BreakSession,
  nowMs: number,
): BreakActionResult {
  if (!isValidBreakTransition(brk.state, 'PAUSED')) {
    return { ok: false, error: `Cannot pause break from state ${brk.state}.` };
  }
  const timing = computeBreakTiming(brk, nowMs);
  if (timing.remainingSec <= 0) {
    return { ok: true, breakSession: reconcileBreakWithNow(brk, nowMs).breakSession };
  }
  return {
    ok: true,
    breakSession: {
      ...brk,
      state: 'PAUSED',
      accumulatedSec: timing.elapsedSec,
      lastResumedAtMs: undefined,
      pausedAtMs: nowMs,
    },
  };
}

export function resumeBreakSession(
  brk: BreakSession,
  nowMs: number,
): BreakActionResult {
  if (brk.state !== 'PAUSED' || !isValidBreakTransition(brk.state, 'RUNNING')) {
    return { ok: false, error: `Cannot resume break from state ${brk.state}.` };
  }
  return {
    ok: true,
    breakSession: {
      ...brk,
      state: 'RUNNING',
      lastResumedAtMs: nowMs,
      pausedAtMs: undefined,
    },
  };
}

export function reconcileBreakWithNow(
  brk: BreakSession,
  nowMs: number,
): { breakSession: BreakSession; justCompleted: boolean } {
  if (brk.state !== 'RUNNING') {
    return { breakSession: brk, justCompleted: false };
  }
  const timing = computeBreakTiming(brk, nowMs);
  if (!timing.isTimerDone) {
    return { breakSession: brk, justCompleted: false };
  }
  const anchor = brk.lastResumedAtMs ?? brk.startedAtMs ?? nowMs;
  const remainingBefore = Math.max(0, brk.plannedDurationSec - brk.accumulatedSec);
  const exactEndMs = Math.min(nowMs, Math.round(anchor + remainingBefore * 1000));
  return {
    justCompleted: true,
    breakSession: {
      ...brk,
      state: 'COMPLETED',
      accumulatedSec: brk.plannedDurationSec,
      lastResumedAtMs: undefined,
      pausedAtMs: undefined,
      endedAtMs: exactEndMs,
    },
  };
}

export function completeBreakEarly(
  brk: BreakSession,
  nowMs: number,
): BreakActionResult {
  if (!isValidBreakTransition(brk.state, 'COMPLETED')) {
    return { ok: false, error: `Cannot complete break from state ${brk.state}.` };
  }
  const timing = computeBreakTiming(brk, nowMs);
  return {
    ok: true,
    breakSession: {
      ...brk,
      state: 'COMPLETED',
      accumulatedSec: timing.elapsedSec,
      lastResumedAtMs: undefined,
      pausedAtMs: undefined,
      endedAtMs: nowMs,
    },
  };
}

// --- Daily Session Summary (Honest recorded time only — zero scores/streaks) ---

export interface DailySessionSummary {
  date: string;
  recordedSeconds: number;
  recordedMinutes: number;
  sessionCount: number;
  subjectsStudied: Subject[];
  records: StudySessionRecord[];
}

export function computeDailySessionSummary(
  history: StudySessionRecord[],
  dateStr: string,
): DailySessionSummary {
  const validToday = history.filter(
    (r) => r.date === dateStr && r.status !== 'cancelled',
  );
  const recordedSeconds = validToday.reduce(
    (sum, r) => sum + Math.max(0, r.actualStudySec),
    0,
  );
  const subjectsStudied = Array.from(
    new Set(validToday.map((r) => r.subject).filter((s): s is Subject => Boolean(s))),
  );
  return {
    date: dateStr,
    recordedSeconds,
    recordedMinutes: Math.round(recordedSeconds / 60),
    sessionCount: validToday.length,
    subjectsStudied,
    records: validToday,
  };
}

// --- Conservative Proactive Notification / Reminder Guard ---

export interface ReminderEligibility {
  allowed: boolean;
  reason?:
    | 'disabled'
    | 'frequency_off'
    | 'quiet_hours'
    | 'snoozed'
    | 'duplicate'
    | 'cooldown';
}

export function canDeliverProactiveReminder(
  prefs: CheckInPreferences,
  nowMs: number,
  nowMinutes: number,
  reminderKey: string,
  options?: { ignoreCooldown?: boolean },
): ReminderEligibility {
  if (!prefs.enabled) {
    return { allowed: false, reason: 'disabled' };
  }
  const frequency = prefs.frequency ?? 'balanced';
  if (frequency === 'off') {
    return { allowed: false, reason: 'frequency_off' };
  }
  if (isWithinQuietHours(nowMinutes, prefs.quietHoursStart, prefs.quietHoursEnd)) {
    return { allowed: false, reason: 'quiet_hours' };
  }
  if (typeof prefs.snoozedUntilMs === 'number' && nowMs < prefs.snoozedUntilMs) {
    return { allowed: false, reason: 'snoozed' };
  }
  if (Array.isArray(prefs.notifiedKeys) && prefs.notifiedKeys.includes(reminderKey)) {
    return { allowed: false, reason: 'duplicate' };
  }
  if (!options?.ignoreCooldown && typeof prefs.lastNotificationAtMs === 'number') {
    const cooldownMs = frequency === 'minimal' ? 180 * 60 * 1000 : 90 * 60 * 1000;
    if (nowMs - prefs.lastNotificationAtMs < cooldownMs) {
      return { allowed: false, reason: 'cooldown' };
    }
  }
  return { allowed: true };
}

// --- Formatting Helpers ---

export function formatClockSeconds(totalSec: number): string {
  const safe = Math.max(0, Math.ceil(totalSec));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

export function formatRecordedDuration(totalSec: number): string {
  const safe = Math.max(0, Math.round(totalSec));
  if (safe === 0) return '0 min';
  if (safe < 60) return `${safe} sec`;
  const mins = Math.floor(safe / 60);
  const remSec = safe % 60;
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    const remMin = mins % 60;
    return remMin > 0 ? `${hrs}h ${remMin}m` : `${hrs}h`;
  }
  return remSec >= 15 && mins < 5 ? `${mins}m ${remSec}s` : `${mins} min`;
}
