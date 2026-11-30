import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canAcceptSessionStartTap,
  canDeliverProactiveReminder,
  cancelStudySession,
  completeBreakEarly,
  computeBreakTiming,
  computeDailySessionSummary,
  computeSessionTiming,
  createBreakSession,
  createReadyStudySession,
  endSessionEarly,
  finalizeCompletedSessionOutcome,
  formatClockSeconds,
  formatRecordedDuration,
  isValidBreakTransition,
  isValidStudySessionTransition,
  pauseBreakSession,
  pauseStudySession,
  prefillSessionFromTask,
  reconcileBreakWithNow,
  reconcileSessionWithNow,
  resumeBreakSession,
  resumeStudySession,
  startBreakSession,
  startStudySession,
} from './studySession.ts';
import type { CheckInPreferences, StudyTask } from '../types/pace.ts';

const SAMPLE_TASK: StudyTask = {
  id: 'task-elec-1',
  date: '2026-11-29',
  title: 'Electrostatics: Gauss Law core concepts + 8 NCERT examples',
  subject: 'Physics',
  chapter: 'Electrostatics & Capacitance',
  type: 'practice',
  priority: 'high',
  durationMin: 35,
  completedMin: 0,
  status: 'pending',
  notes: 'Start with first concept — phone away.',
};

const BASE_PREFS: CheckInPreferences = {
  enabled: true,
  browserNotifications: true,
  quietHoursStart: '22:30',
  quietHoursEnd: '06:30',
  frequency: 'balanced',
  slots: {
    morning: { enabled: true, time: '08:00' },
    milestone: { enabled: true, time: '14:00' },
    followup: { enabled: true, time: '18:30' },
    evening: { enabled: true, time: '21:15' },
  },
  notifiedKeys: [],
};

test('prefillSessionFromTask copies task metadata without losing chapter or goal', () => {
  const draft = prefillSessionFromTask(SAMPLE_TASK, 'home');
  assert.equal(draft.taskId, 'task-elec-1');
  assert.equal(draft.subject, 'Physics');
  assert.equal(draft.topic, 'Electrostatics & Capacitance');
  assert.equal(draft.goal, 'Start with first concept — phone away.');
  assert.equal(draft.durationMin, 35);
  assert.equal(draft.priority, 'high');
  assert.equal(draft.origin, 'home');
});

test('validates deterministic study session transitions and rejects invalid transitions', () => {
  assert.equal(isValidStudySessionTransition('READY', 'RUNNING'), true);
  assert.equal(isValidStudySessionTransition('READY', 'CANCELLED'), true);
  assert.equal(isValidStudySessionTransition('READY', 'COMPLETED'), false);
  assert.equal(isValidStudySessionTransition('RUNNING', 'PAUSED'), true);
  assert.equal(isValidStudySessionTransition('PAUSED', 'RUNNING'), true);
  assert.equal(isValidStudySessionTransition('COMPLETED', 'RUNNING'), false);
  assert.equal(isValidStudySessionTransition('CANCELLED', 'COMPLETED'), false);

  const t0 = 1_700_000_000_000;
  const created = createReadyStudySession({ origin: 'manual', durationMin: 25 }, t0, null);
  assert.equal(created.ok, true);
  if (!created.ok) return;

  // Cannot pause or complete before starting
  assert.equal(pauseStudySession(created.session, t0 + 1000).ok, false);
  assert.equal(endSessionEarly(created.session, t0 + 1000).ok, false);

  // Start -> Running
  const started = startStudySession(created.session, t0);
  assert.equal(started.ok, true);
  if (!started.ok) return;

  // Cannot start again while running
  assert.equal(startStudySession(started.session, t0 + 1000).ok, false);

  // Cannot resume while running
  assert.equal(resumeStudySession(started.session, t0 + 1000).ok, false);
});

test('prevents duplicate concurrent sessions and debounces rapid start taps', () => {
  const t0 = 1_700_000_000_000;
  assert.equal(canAcceptSessionStartTap(null, t0), true);
  assert.equal(canAcceptSessionStartTap(t0, t0 + 150), false);
  assert.equal(canAcceptSessionStartTap(t0, t0 + 450), true);

  const first = createReadyStudySession({ origin: 'home', durationMin: 25 }, t0, null);
  assert.equal(first.ok, true);
  if (!first.ok) return;
  const running = startStudySession(first.session, t0);
  assert.equal(running.ok, true);
  if (!running.ok) return;

  // Attempting to create a second session while first is RUNNING must fail
  const duplicateWhileRunning = createReadyStudySession(
    { origin: 'plan', durationMin: 20 },
    t0 + 5000,
    running.session,
  );
  assert.equal(duplicateWhileRunning.ok, false);

  // Attempting while PAUSED must also fail
  const paused = pauseStudySession(running.session, t0 + 60_000);
  assert.equal(paused.ok, true);
  if (!paused.ok) return;
  const duplicateWhilePaused = createReadyStudySession(
    { origin: 'mentor', durationMin: 20 },
    t0 + 70_000,
    paused.session,
  );
  assert.equal(duplicateWhilePaused.ok, false);
});

test('timestamp-based timer accurately tracks start, pause, resume, background drift, and reload', () => {
  const t0 = 1_700_000_000_000;
  const created = createReadyStudySession(
    { origin: 'home', taskId: SAMPLE_TASK.id, taskTitle: SAMPLE_TASK.title, durationMin: 25 },
    t0,
    null,
  );
  assert.equal(created.ok, true);
  if (!created.ok) return;

  const started = startStudySession(created.session, t0);
  assert.equal(started.ok, true);
  if (!started.ok) return;

  // 10 minutes pass while tab is in background (no interval ticks occurred!)
  const t10m = t0 + 10 * 60 * 1000;
  const snap10m = computeSessionTiming(started.session, t10m);
  assert.equal(snap10m.elapsedSec, 600);
  assert.equal(snap10m.remainingSec, 900);
  assert.equal(snap10m.progressPercent, 40);
  assert.equal(snap10m.isTimerDone, false);

  // Pause at 10m and stay paused for 7m (simulated reload while paused)
  const paused = pauseStudySession(started.session, t10m);
  assert.equal(paused.ok, true);
  if (!paused.ok) return;
  const t17m = t10m + 7 * 60 * 1000;
  const snapWhilePaused = computeSessionTiming(paused.session, t17m);
  assert.equal(snapWhilePaused.elapsedSec, 600); // No invented study time during pause!
  assert.equal(snapWhilePaused.remainingSec, 900);
  assert.equal(snapWhilePaused.pauseSec, 420);

  // Reconcile while paused does NOT complete or alter session
  const recPaused = reconcileSessionWithNow(paused.session, t17m + 3600 * 1000);
  assert.equal(recPaused.justCompleted, false);
  assert.equal(recPaused.session.state, 'PAUSED');

  // Resume at t17m and let 20m pass (exceeding remaining 15m — simulates tab asleep past end)
  const resumed = resumeStudySession(paused.session, t17m);
  assert.equal(resumed.ok, true);
  if (!resumed.ok) return;
  assert.equal(resumed.session.accumulatedPauseSec, 420);

  const t37m = t17m + 20 * 60 * 1000;
  const recDone = reconcileSessionWithNow(resumed.session, t37m);
  assert.equal(recDone.justCompleted, true);
  assert.equal(recDone.session.state, 'COMPLETED');
  assert.equal(recDone.session.accumulatedStudySec, 25 * 60); // Never inflated past 25m
  assert.equal(recDone.session.endedAtMs, t17m + 15 * 60 * 1000); // Exact completion timestamp
  assert.equal(recDone.session.endedEarly, false);

  // Reconciling again must NOT double-complete
  const recAgain = reconcileSessionWithNow(recDone.session, t37m + 5000);
  assert.equal(recAgain.justCompleted, false);
  assert.equal(recAgain.session.state, 'COMPLETED');
});

test('ending early records exact elapsed study time and cancelled sessions cannot be recorded as completed', () => {
  const t0 = 1_700_000_000_000;
  const created = createReadyStudySession(
    { origin: 'plan', taskId: SAMPLE_TASK.id, taskTitle: SAMPLE_TASK.title, subject: 'Physics', durationMin: 30 },
    t0,
    null,
  );
  assert.equal(created.ok, true);
  if (!created.ok) return;
  const running = startStudySession(created.session, t0);
  assert.equal(running.ok, true);
  if (!running.ok) return;

  // End early after 12 minutes
  const ended = endSessionEarly(running.session, t0 + 12 * 60 * 1000);
  assert.equal(ended.ok, true);
  if (!ended.ok) return;
  assert.equal(ended.session.state, 'COMPLETED');
  assert.equal(ended.session.endedEarly, true);
  assert.equal(ended.session.accumulatedStudySec, 12 * 60);

  // Separate cancelled session
  const created2 = createReadyStudySession({ origin: 'manual', durationMin: 20 }, t0, null);
  assert.equal(created2.ok, true);
  if (!created2.ok) return;
  const running2 = startStudySession(created2.session, t0);
  assert.equal(running2.ok, true);
  if (!running2.ok) return;
  const cancelled = cancelStudySession(running2.session, t0 + 3 * 60 * 1000);
  assert.equal(cancelled.ok, true);
  if (!cancelled.ok) return;
  assert.equal(cancelled.session.state, 'CANCELLED');

  // Trying to record a cancelled session as completed must be rejected
  const rejected = finalizeCompletedSessionOutcome(cancelled.session, [], {
    outcome: 'finished',
    confirmTaskCompleted: true,
    nowMs: t0 + 3 * 60 * 1000,
    linkedTask: SAMPLE_TASK,
  });
  assert.equal(rejected.ok, false);
});

test('all 4 completion outcomes update linked tasks safely without accidental completion or duplicate records', () => {
  const t0 = 1_700_000_000_000;
  const makeCompleted = (id: string, elapsedMin: number) => {
    const c = createReadyStudySession(
      {
        id,
        origin: 'home',
        taskId: SAMPLE_TASK.id,
        taskTitle: SAMPLE_TASK.title,
        subject: 'Physics',
        topic: 'Electrostatics',
        durationMin: 35,
      },
      t0,
      null,
    );
    assert.equal(c.ok, true);
    if (!c.ok) throw new Error('unexpected');
    const r = startStudySession(c.session, t0);
    assert.equal(r.ok, true);
    if (!r.ok) throw new Error('unexpected');
    const e = endSessionEarly(r.session, t0 + elapsedMin * 60 * 1000);
    assert.equal(e.ok, true);
    if (!e.ok) throw new Error('unexpected');
    return e.session;
  };

  // 1. Finished WITHOUT explicit task confirmation -> MUST NOT mark task completed
  const s1 = makeCompleted('sess-1', 35);
  const finUnconfirmed = finalizeCompletedSessionOutcome(s1, [], {
    outcome: 'finished',
    confirmTaskCompleted: false,
    nowMs: t0 + 35 * 60 * 1000,
    linkedTask: SAMPLE_TASK,
  });
  assert.equal(finUnconfirmed.ok, true);
  if (!finUnconfirmed.ok) return;
  assert.equal(finUnconfirmed.result.taskPatch?.status, 'partial');
  assert.equal(finUnconfirmed.result.history.length, 1);

  // Re-submitting same session ID with confirmTaskCompleted=true updates idempotently (no duplicate record!)
  const finConfirmed = finalizeCompletedSessionOutcome(s1, finUnconfirmed.result.history, {
    outcome: 'finished',
    confirmTaskCompleted: true,
    nowMs: t0 + 35 * 60 * 1000,
    linkedTask: SAMPLE_TASK,
  });
  assert.equal(finConfirmed.ok, true);
  if (!finConfirmed.ok) return;
  assert.equal(finConfirmed.result.history.length, 1);
  assert.equal(finConfirmed.result.taskPatch?.status, 'completed');
  assert.equal(finConfirmed.result.taskPatch?.completedMin, 35);

  // 2. Partial -> sets partial + accumulated minutes + optional reflection
  const s2 = makeCompleted('sess-2', 18);
  const partialRes = finalizeCompletedSessionOutcome(s2, finConfirmed.result.history, {
    outcome: 'partial',
    reflection: '4 NCERT examples remain',
    nowMs: t0 + 18 * 60 * 1000,
    linkedTask: SAMPLE_TASK,
  });
  assert.equal(partialRes.ok, true);
  if (!partialRes.ok) return;
  assert.equal(partialRes.result.history.length, 2);
  assert.equal(partialRes.result.taskPatch?.status, 'partial');
  assert.equal(partialRes.result.taskPatch?.completedMin, 18);
  assert.equal(partialRes.result.taskPatch?.obstacleReason, '4 NCERT examples remain');

  // 3. Struggling -> never marks task completed, records obstacle
  const s3 = makeCompleted('sess-3', 10);
  const struggleRes = finalizeCompletedSessionOutcome(s3, partialRes.result.history, {
    outcome: 'struggling',
    reflection: 'Gaussian surface symmetry is confusing',
    nowMs: t0 + 10 * 60 * 1000,
    linkedTask: SAMPLE_TASK,
  });
  assert.equal(struggleRes.ok, true);
  if (!struggleRes.ok) return;
  assert.notEqual(struggleRes.result.taskPatch?.status, 'completed');
  assert.equal(struggleRes.result.taskPatch?.obstacleReason, 'Gaussian surface symmetry is confusing');

  // 4. Interrupted -> preserves task gently without completing or shaming
  const s4 = makeCompleted('sess-4', 8);
  const interruptedRes = finalizeCompletedSessionOutcome(s4, struggleRes.result.history, {
    outcome: 'interrupted',
    nowMs: t0 + 8 * 60 * 1000,
    linkedTask: SAMPLE_TASK,
  });
  assert.equal(interruptedRes.ok, true);
  if (!interruptedRes.ok) return;
  assert.equal(interruptedRes.result.taskPatch?.status, 'partial');
  assert.equal(interruptedRes.result.taskPatch?.completedMin, 8);
});

test('break lifecycle transitions cleanly and reconciles completion exactly once', () => {
  assert.equal(isValidBreakTransition('READY', 'RUNNING'), true);
  assert.equal(isValidBreakTransition('COMPLETED', 'RUNNING'), false);

  const t0 = 1_700_000_000_000;
  const created = createBreakSession(5 * 60, t0);
  assert.equal(created.ok, true);
  if (!created.ok) return;

  const running = startBreakSession(created.breakSession, t0);
  assert.equal(running.ok, true);
  if (!running.ok) return;

  // Pause at 2 min
  const paused = pauseBreakSession(running.breakSession, t0 + 120_000);
  assert.equal(paused.ok, true);
  if (!paused.ok) return;
  assert.equal(computeBreakTiming(paused.breakSession, t0 + 200_000).remainingSec, 180);

  // Resume at t0 + 200s, jump past remaining 180s
  const resumed = resumeBreakSession(paused.breakSession, t0 + 200_000);
  assert.equal(resumed.ok, true);
  if (!resumed.ok) return;

  const done = reconcileBreakWithNow(resumed.breakSession, t0 + 400_000);
  assert.equal(done.justCompleted, true);
  assert.equal(done.breakSession.state, 'COMPLETED');
  assert.equal(done.breakSession.accumulatedSec, 300);

  // Second reconcile does not re-trigger
  const doneAgain = reconcileBreakWithNow(done.breakSession, t0 + 410_000);
  assert.equal(doneAgain.justCompleted, false);

  // Early break finish works from RUNNING
  const created2 = createBreakSession(600, t0);
  assert.equal(created2.ok, true);
  if (!created2.ok) return;
  const running2 = startBreakSession(created2.breakSession, t0);
  assert.equal(running2.ok, true);
  if (!running2.ok) return;
  const early = completeBreakEarly(running2.breakSession, t0 + 90_000);
  assert.equal(early.ok, true);
  if (!early.ok) return;
  assert.equal(early.breakSession.state, 'COMPLETED');
  assert.equal(early.breakSession.accumulatedSec, 90);
});

test('computeDailySessionSummary excludes cancelled sessions and totals honest recorded minutes', () => {
  const summary = computeDailySessionSummary(
    [
      {
        id: 'r1',
        date: '2026-11-29',
        subject: 'Physics',
        topic: 'Electrostatics',
        goal: 'Gauss Law',
        origin: 'home',
        plannedDurationSec: 1800,
        actualStudySec: 1500, // 25 min
        pauseDurationSec: 60,
        status: 'completed',
        outcome: 'finished',
        endedAtMs: 1_700_000_100_000,
      },
      {
        id: 'r2',
        date: '2026-11-29',
        subject: 'Chemistry',
        topic: 'GOC',
        goal: 'PYQs',
        origin: 'plan',
        plannedDurationSec: 1800,
        actualStudySec: 600, // 10 min
        pauseDurationSec: 0,
        status: 'ended_early',
        outcome: 'partial',
        endedAtMs: 1_700_000_200_000,
      },
      {
        id: 'r3',
        date: '2026-11-29',
        subject: 'Biology',
        topic: 'Cell',
        goal: 'Reading',
        origin: 'manual',
        plannedDurationSec: 1200,
        actualStudySec: 300,
        pauseDurationSec: 0,
        status: 'cancelled',
        endedAtMs: 1_700_000_300_000,
      },
      {
        id: 'r4',
        date: '2026-11-28',
        subject: 'Biology',
        topic: 'Genetics',
        goal: 'Notes',
        origin: 'home',
        plannedDurationSec: 1800,
        actualStudySec: 1800,
        pauseDurationSec: 0,
        status: 'completed',
        outcome: 'finished',
        endedAtMs: 1_699_900_000_000,
      },
    ],
    '2026-11-29',
  );

  assert.equal(summary.sessionCount, 2);
  assert.equal(summary.recordedSeconds, 2100);
  assert.equal(summary.recordedMinutes, 35);
  assert.deepEqual(summary.subjectsStudied, ['Physics', 'Chemistry']);
});

test('canDeliverProactiveReminder enforces opt-out, quiet hours, snooze, deduplication, and cooldown', () => {
  const nowMs = 1_700_000_000_000;
  const afternoonMin = 15 * 60; // 3:00 PM
  const nightMin = 23 * 60; // 11:00 PM (inside 22:30 - 06:30 quiet hours)

  // Allowed normally
  assert.equal(
    canDeliverProactiveReminder(BASE_PREFS, nowMs, afternoonMin, 'key-1').allowed,
    true,
  );

  // Blocked when disabled
  assert.equal(
    canDeliverProactiveReminder({ ...BASE_PREFS, enabled: false }, nowMs, afternoonMin, 'key-1').reason,
    'disabled',
  );

  // Blocked when frequency is off
  assert.equal(
    canDeliverProactiveReminder({ ...BASE_PREFS, frequency: 'off' }, nowMs, afternoonMin, 'key-1').reason,
    'frequency_off',
  );

  // Blocked in quiet hours
  assert.equal(
    canDeliverProactiveReminder(BASE_PREFS, nowMs, nightMin, 'key-1').reason,
    'quiet_hours',
  );

  // Blocked when snoozed
  assert.equal(
    canDeliverProactiveReminder(
      { ...BASE_PREFS, snoozedUntilMs: nowMs + 60_000 },
      nowMs,
      afternoonMin,
      'key-1',
    ).reason,
    'snoozed',
  );

  // Blocked on duplicate key
  assert.equal(
    canDeliverProactiveReminder(
      { ...BASE_PREFS, notifiedKeys: ['key-1'] },
      nowMs,
      afternoonMin,
      'key-1',
    ).reason,
    'duplicate',
  );

  // Blocked during conservative cooldown (balanced = 90m)
  assert.equal(
    canDeliverProactiveReminder(
      { ...BASE_PREFS, lastNotificationAtMs: nowMs - 30 * 60 * 1000 },
      nowMs,
      afternoonMin,
      'key-2',
    ).reason,
    'cooldown',
  );

  // Allowed after cooldown expires
  assert.equal(
    canDeliverProactiveReminder(
      { ...BASE_PREFS, lastNotificationAtMs: nowMs - 100 * 60 * 1000 },
      nowMs,
      afternoonMin,
      'key-2',
    ).allowed,
    true,
  );
});

test('clock and recorded duration formatters render clean human values', () => {
  assert.equal(formatClockSeconds(0), '00:00');
  assert.equal(formatClockSeconds(65), '01:05');
  assert.equal(formatClockSeconds(3661), '1:01:01');
  assert.equal(formatRecordedDuration(0), '0 min');
  assert.equal(formatRecordedDuration(45), '45 sec');
  assert.equal(formatRecordedDuration(1500), '25 min');
  assert.equal(formatRecordedDuration(5400), '1h 30m');
});

test('buildMentorContextPacket includes active session, break, daily recorded time, and lastSessionEvent', async () => {
  const { buildMentorContextPacket } = await import('./mentorIntelligence.ts');
  const t0 = Date.UTC(2026, 10, 29, 10, 0, 0);
  const created = createReadyStudySession(
    {
      origin: 'home',
      taskId: SAMPLE_TASK.id,
      taskTitle: SAMPLE_TASK.title,
      subject: 'Physics',
      topic: 'Electrostatics',
      durationMin: 30,
    },
    t0,
    null,
  );
  assert.equal(created.ok, true);
  if (!created.ok) return;
  const running = startStudySession(created.session, t0);
  assert.equal(running.ok, true);
  if (!running.ok) return;

  const packet = buildMentorContextPacket({
    profile: { name: 'Aarav', exam: 'NEET UG', dailyHours: 5, weakSubjects: ['Physics'], language: 'hinglish' },
    todayDate: '2026-11-29',
    tasks: [SAMPLE_TASK],
    activeSession: running.session,
    activeBreak: null,
    sessionHistory: [
      {
        id: 'hist-1',
        date: '2026-11-29',
        subject: 'Biology',
        topic: 'Genetics',
        goal: 'NCERT Reading',
        origin: 'home',
        plannedDurationSec: 1800,
        actualStudySec: 1500,
        pauseDurationSec: 0,
        status: 'completed',
        outcome: 'finished',
        endedAtMs: t0 - 600_000,
      },
    ],
    lastSessionEvent: {
      type: 'started',
      timestampMs: t0,
      summary: 'Started 30-min Physics session',
      subject: 'Physics',
    },
    nowMs: t0 + 10 * 60 * 1000,
  });

  assert.ok(packet.studySessionContext);
  assert.equal(packet.studySessionContext.activeSession?.state, 'RUNNING');
  assert.equal(packet.studySessionContext.activeSession?.elapsedMin, 10);
  assert.equal(packet.studySessionContext.activeSession?.remainingMin, 20);
  assert.equal(packet.studySessionContext.todayRecordedMinutes, 25);
  assert.equal(packet.studySessionContext.todaySessionCount, 1);
  assert.equal(packet.studySessionContext.lastSessionEvent?.type, 'started');
});

