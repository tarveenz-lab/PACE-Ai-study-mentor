import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyRecoveryPlan,
  computeDailyProgress,
  computeSyllabusStats,
  computeWeeklyConsistency,
  cycleSyllabusStatus,
  detectMentorModeHint,
  evaluateProactiveCheckIn,
  isWithinQuietHours,
  selectNextActionableTask,
  validateMockScoreInput,
  validateTaskInput,
} from './paceEngine';
import type { CheckInPreferences, RecoveryPlanResult, StudyTask, SyllabusTopic } from '../types/pace';

test('computeDailyProgress calculates completed, partial, pending, and completion percentage accurately', () => {
  const tasks: StudyTask[] = [
    { id: '1', date: '2026-11-28', title: 'Bio NCERT', subject: 'Biology', type: 'revision', priority: 'high', durationMin: 40, status: 'completed' },
    { id: '2', date: '2026-11-28', title: 'Electrostatics', subject: 'Physics', type: 'practice', priority: 'high', durationMin: 40, completedMin: 20, status: 'partial' },
    { id: '3', date: '2026-11-28', title: 'GOC PYQs', subject: 'Chemistry', type: 'practice', priority: 'medium', durationMin: 40, status: 'pending' },
    { id: '4', date: '2026-11-28', title: 'Deferred task', subject: 'Physics', type: 'learn', priority: 'low', durationMin: 60, status: 'deferred' },
  ];

  const progress = computeDailyProgress(tasks, '2026-11-28');
  assert.equal(progress.totalCount, 3);
  assert.equal(progress.completedCount, 1);
  assert.equal(progress.partialCount, 1);
  assert.equal(progress.pendingCount, 1);
  assert.equal(progress.deferredCount, 1);
  assert.equal(progress.plannedMinutes, 120);
  assert.equal(progress.completedMinutes, 60);
  assert.equal(progress.completionPercent, 50);
});

test('selectNextActionableTask prefers in_progress, then committed, then highest priority', () => {
  const tasks: StudyTask[] = [
    { id: '1', date: '2026-11-28', title: 'Low task', subject: 'Biology', type: 'revision', priority: 'low', durationMin: 30, status: 'pending' },
    { id: '2', date: '2026-11-28', title: 'Committed task', subject: 'Physics', type: 'practice', priority: 'medium', durationMin: 35, status: 'pending', isCommitted: true },
    { id: '3', date: '2026-11-28', title: 'High task', subject: 'Chemistry', type: 'practice', priority: 'high', durationMin: 45, status: 'pending' },
  ];
  const next = selectNextActionableTask(tasks, '2026-11-28');
  assert.equal(next?.id, '2');
});

test('isWithinQuietHours handles overnight quiet window properly', () => {
  assert.equal(isWithinQuietHours(23 * 60, '22:30', '06:30'), true);
  assert.equal(isWithinQuietHours(5 * 60 + 30, '22:30', '06:30'), true);
  assert.equal(isWithinQuietHours(14 * 60, '22:30', '06:30'), false);
});

test('evaluateProactiveCheckIn respects opt-out, quiet hours, and already-completed slots', () => {
  const prefs: CheckInPreferences = {
    enabled: true,
    browserNotifications: false,
    quietHoursStart: '22:30',
    quietHoursEnd: '06:30',
    slots: {
      morning: { enabled: true, time: '08:00' },
      milestone: { enabled: true, time: '14:00' },
      followup: { enabled: true, time: '18:30' },
      evening: { enabled: true, time: '21:15' },
    },
  };
  const tasks: StudyTask[] = [
    { id: 't1', date: '2026-11-28', title: 'Gauss Law', subject: 'Physics', type: 'practice', priority: 'high', durationMin: 35, status: 'pending' },
  ];

  // Quiet hours -> null
  assert.equal(evaluateProactiveCheckIn(prefs, tasks, '2026-11-28', 23 * 60, []), null);
  // Active milestone window -> returns milestone
  const prompt = evaluateProactiveCheckIn(prefs, tasks, '2026-11-28', 14 * 60 + 30, []);
  assert.equal(prompt?.kind, 'milestone');
  // Already completed -> null
  const afterDone = evaluateProactiveCheckIn(prefs, tasks, '2026-11-28', 14 * 60 + 30, ['2026-11-28:milestone']);
  assert.equal(afterDone, null);
  // Disabled -> null
  assert.equal(evaluateProactiveCheckIn({ ...prefs, enabled: false }, tasks, '2026-11-28', 14 * 60 + 30, []), null);
});

test('applyRecoveryPlan prioritizes today realistically, defers lower priority, and drops explicit items without stacking', () => {
  const existing: StudyTask[] = [
    { id: 'done-1', date: '2026-11-28', title: 'Morning Bio', subject: 'Biology', type: 'revision', priority: 'high', durationMin: 40, status: 'completed' },
    { id: 'old-1', date: '2026-11-26', title: 'Long Optional Lecture', subject: 'Physics', type: 'learn', priority: 'low', durationMin: 90, status: 'pending' },
    { id: 'old-2', date: '2026-11-27', title: 'Equilibrium Extra Sheet', subject: 'Chemistry', type: 'practice', priority: 'medium', durationMin: 45, status: 'pending' },
  ];

  const recovery: RecoveryPlanResult = {
    mentorExplanation: 'Prioritized mock-critical topics for your 4 hours.',
    prioritizedToday: [
      { title: 'Electrostatics 15 High-Yield PYQs', subject: 'Physics', type: 'practice', priority: 'high', durationMin: 45, reason: 'Appears in Sunday mock test' },
    ],
    deferred: [
      { taskId: 'old-2', title: 'Equilibrium Extra Sheet', subject: 'Chemistry', reason: 'Move to tomorrow after mock' },
    ],
    dropped: [
      { taskId: 'old-1', title: 'Long Optional Lecture', subject: 'Physics', reason: 'Too time-heavy; use summary notes instead' },
    ],
    immediateFirstStep: {
      title: 'Electrostatics 15 High-Yield PYQs',
      subject: 'Physics',
      durationMin: 45,
      taskType: 'practice',
      startsInLabel: 'Start now',
    },
  };

  const result = applyRecoveryPlan(existing, recovery, '2026-11-28');
  assert.equal(result.some((t) => t.id === 'old-1'), false, 'Dropped task should be removed');
  assert.equal(result.some((t) => t.id === 'done-1' && t.status === 'completed'), true, 'Completed task preserved');
  const deferredTask = result.find((t) => t.id === 'old-2');
  assert.equal(deferredTask?.status, 'deferred');
  assert.equal(deferredTask?.date, '2026-11-29');
  const newToday = result.find((t) => t.title === 'Electrostatics 15 High-Yield PYQs');
  assert.equal(newToday?.date, '2026-11-28');
  assert.equal(newToday?.isCommitted, true);
});

test('computeSyllabusStats and cycleSyllabusStatus work deterministically', () => {
  const topics: SyllabusTopic[] = [
    { id: 'p1', subject: 'Physics', unit: 'Mech', chapter: 'Kinematics', ncertClass: '11', weightage: 'high', status: 'revision', isWeak: false },
    { id: 'p2', subject: 'Physics', unit: 'EM', chapter: 'Electrostatics', ncertClass: '12', weightage: 'high', status: 'not_started', isWeak: true },
  ];
  const stats = computeSyllabusStats(topics);
  const phy = stats.bySubject.find((s) => s.subject === 'Physics');
  assert.equal(phy?.progressPercent, 50);
  assert.equal(stats.weakTopics.length, 1);
  assert.equal(cycleSyllabusStatus('not_started'), 'learning');
  assert.equal(cycleSyllabusStatus('revision'), 'not_started');
});

test('validateTaskInput and validateMockScoreInput reject invalid inputs cleanly', () => {
  assert.equal(validateTaskInput({ title: '', durationMin: 30, subject: 'Physics' }).valid, false);
  assert.equal(validateTaskInput({ title: 'Valid task', durationMin: 5, subject: 'Physics' }).valid, false);
  assert.equal(validateTaskInput({ title: 'Valid task', durationMin: 45, subject: 'Biology' }).valid, true);

  assert.equal(validateMockScoreInput({ title: '', physics: 100, chemistry: 100, biology: 300 }).valid, false);
  assert.equal(validateMockScoreInput({ title: 'Mock 4', physics: 200, chemistry: 100, biology: 300 }).valid, false);
  assert.equal(validateMockScoreInput({ title: 'Mock 4', physics: 120, chemistry: 140, biology: 310 }).valid, true);
});

test('computeWeeklyConsistency detects lecture-heavy imbalance and computes mock score delta', () => {
  const tasks: StudyTask[] = [
    { id: '1', date: '2026-11-28', title: 'Long Lecture 1', subject: 'Physics', type: 'learn', priority: 'high', durationMin: 90, status: 'completed' },
    { id: '2', date: '2026-11-27', title: 'Short PYQ', subject: 'Biology', type: 'practice', priority: 'medium', durationMin: 20, status: 'completed' },
  ];
  const mocks = [
    { id: 'm1', date: '2026-11-15', title: 'Mock 1', totalScore: 500, physics: 100, chemistry: 120, biology: 280 },
    { id: 'm2', date: '2026-11-25', title: 'Mock 2', totalScore: 545, physics: 115, chemistry: 135, biology: 295 },
  ];
  const report = computeWeeklyConsistency(tasks, mocks, '2026-11-28');
  assert.equal(report.lectureHeavyWarning, true);
  assert.equal(report.latestMockScore, 545);
  assert.equal(report.mockDelta, 45);
  assert.equal(detectMentorModeHint(tasks, '2026-11-28'), 'celebration');
});

test('buildFallbackStarterPlan generates a realistic 3-day starter plan respecting weak subjects and daily hours', async () => {
  const { buildFallbackStarterPlan } = await import('./paceEngine');
  const fallback = buildFallbackStarterPlan(
    { name: 'Riya', dailyHours: 3, weakSubjects: ['Chemistry'], language: 'hinglish' },
    '2026-11-29',
  );
  assert.equal(fallback.tasks.length, 6);
  assert.equal(fallback.tasks[0].subject, 'Chemistry');
  assert.equal(fallback.tasks[0].date, '2026-11-29');
  assert.equal(fallback.tasks[0].durationMin, 25);
  assert.equal(fallback.tasks[0].isCommitted, true);
  assert.equal(fallback.tasks.some((t) => t.date === '2026-11-30'), true);
  assert.equal(fallback.tasks.some((t) => t.date === '2026-12-01'), true);
  assert.equal(fallback.mentorSummary.includes('Riya'), true);
});

test('buildCheckInPrefsFromStyle maps Light, Balanced, and Active onboarding choices accurately', async () => {
  const { buildCheckInPrefsFromStyle } = await import('./paceEngine');
  const base: CheckInPreferences = {
    enabled: true,
    browserNotifications: false,
    quietHoursStart: '22:30',
    quietHoursEnd: '06:30',
    slots: {
      morning: { enabled: true, time: '08:00' },
      milestone: { enabled: true, time: '14:00' },
      followup: { enabled: true, time: '18:30' },
      evening: { enabled: true, time: '21:15' },
    },
  };

  const light = buildCheckInPrefsFromStyle('Light (Only when I open PACE)', base);
  assert.equal(light.enabled, false);
  assert.equal(light.slots.morning.enabled, false);
  assert.equal(light.slots.evening.enabled, false);

  const balanced = buildCheckInPrefsFromStyle('Balanced (Morning + Evening check-ins)', base);
  assert.equal(balanced.enabled, true);
  assert.equal(balanced.slots.morning.enabled, true);
  assert.equal(balanced.slots.evening.enabled, true);
  assert.equal(balanced.slots.milestone.enabled, false);
  assert.equal(balanced.slots.followup.enabled, false);

  const active = buildCheckInPrefsFromStyle('Active accountability (Morning, Mid-day, Evening)', base);
  assert.equal(active.enabled, true);
  assert.equal(active.slots.milestone.enabled, true);
  assert.equal(active.slots.followup.enabled, true);
});

