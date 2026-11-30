import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeMentorTurn,
  buildMentorContextPacket,
  classifySetbackReason,
  sanitizeRecoveryPlan,
} from './mentorIntelligence.ts';
import { applyRecoveryPlan } from './paceEngine.ts';
import type {
  MentorMessage,
  MockTestResult,
  RecoveryPlanResult,
  StudentProfile,
  StudyTask,
  SyllabusTopic,
} from '../types/pace.ts';

const BASE_PROFILE: StudentProfile = {
  name: 'Aarav Sharma',
  exam: 'NEET UG',
  examDate: '2027-05-02',
  prepLevel: 'Class 12 + Online Coaching',
  dailyHours: 5,
  studyRoutine: 'School till 2 PM, self-study in evening',
  weakSubjects: ['Physics'],
  biggestStruggle: 'Physics numericals backlog and evening distraction',
  language: 'hinglish',
  onboarded: true,
};

const BASE_SYLLABUS: SyllabusTopic[] = [
  {
    id: 'phy-electrostatics',
    subject: 'Physics',
    unit: 'Electromagnetism',
    chapter: 'Electrostatics & Capacitance',
    ncertClass: '12',
    weightage: 'high',
    status: 'learning',
    isWeak: true,
  },
  {
    id: 'chem-goc',
    subject: 'Chemistry',
    unit: 'Organic Chemistry',
    chapter: 'General Organic Chemistry (GOC)',
    ncertClass: '11',
    weightage: 'high',
    status: 'practice',
    isWeak: false,
  },
  {
    id: 'bio-genetics',
    subject: 'Biology',
    unit: 'Genetics',
    chapter: 'Molecular Basis of Inheritance',
    ncertClass: '12',
    weightage: 'high',
    status: 'revision',
    isWeak: false,
  },
];

const BASE_MOCKS: MockTestResult[] = [
  {
    id: 'm1',
    date: '2026-11-21',
    title: 'Part Test 03',
    totalScore: 554,
    physics: 118,
    chemistry: 138,
    biology: 298,
    weakNotes: 'Gauss Law numericals left unattempted.',
  },
];

const BASE_TASKS: StudyTask[] = [
  {
    id: 'past-1',
    date: '2026-11-26',
    title: 'Electrostatics Lecture 04 — Gauss Law',
    subject: 'Physics',
    type: 'learn',
    priority: 'high',
    durationMin: 60,
    completedMin: 25,
    status: 'partial',
    obstacleReason: 'Got stuck on symmetry problems',
    postponeCount: 2,
  },
  {
    id: 'today-1',
    date: '2026-11-28',
    title: 'Biology NCERT: DNA Replication',
    subject: 'Biology',
    type: 'revision',
    priority: 'high',
    durationMin: 40,
    completedMin: 40,
    status: 'completed',
  },
  {
    id: 'today-2',
    date: '2026-11-28',
    title: 'Electrostatics: Gauss Law 8 NCERT Examples',
    subject: 'Physics',
    type: 'practice',
    priority: 'high',
    durationMin: 35,
    status: 'pending',
    postponeCount: 2,
    isCommitted: true,
  },
  {
    id: 'today-3',
    date: '2026-11-28',
    title: 'GOC Acidity & Basicity — 20 PYQs',
    subject: 'Chemistry',
    type: 'practice',
    priority: 'medium',
    durationMin: 45,
    status: 'pending',
  },
  {
    id: 'today-4',
    date: '2026-11-28',
    title: 'Review Sunday Part-Test Mistakes',
    subject: 'Physics',
    type: 'mock_review',
    priority: 'medium',
    durationMin: 30,
    status: 'deferred',
    obstacleReason: 'Lack of time',
    postponeCount: 1,
  },
  {
    id: 'tmrw-1',
    date: '2026-11-29',
    title: 'Current Electricity Lecture + Formula Sheet',
    subject: 'Physics',
    type: 'learn',
    priority: 'high',
    durationMin: 55,
    status: 'pending',
  },
];

const BASE_MESSAGES: MentorMessage[] = [
  {
    id: 'm-1',
    role: 'mentor',
    text: 'Let us try 8 Gauss Law examples first.',
    timestamp: '2026-11-28T10:00:00Z',
    mode: 'support',
    suggestedCommitment: {
      title: 'Electrostatics: Gauss Law 8 NCERT Examples',
      subject: 'Physics',
      durationMin: 35,
      taskType: 'practice',
      startsInLabel: 'Next 35 mins',
    },
    commitmentAccepted: true,
  },
];

test('buildMentorContextPacket constructs complete, privacy-minimized structured context without fabricating data', () => {
  const ctx = buildMentorContextPacket({
    profile: BASE_PROFILE,
    todayDate: '2026-11-28',
    tasks: BASE_TASKS,
    syllabus: BASE_SYLLABUS,
    recentMocks: BASE_MOCKS,
    messages: BASE_MESSAGES,
    language: 'hinglish',
  });

  // Uses first name only (privacy minimization)
  assert.equal(ctx.student.firstName, 'Aarav');
  assert.equal(ctx.student.dailyHours, 5);
  assert.equal(typeof ctx.student.daysUntilExam, 'number');

  // Task status buckets
  assert.equal(ctx.tasksByStatus.completed.length, 1);
  assert.equal(ctx.tasksByStatus.pending.length, 2);
  assert.equal(ctx.tasksByStatus.deferred.length, 1);
  assert.equal(ctx.tasksByStatus.missedBacklog.length, 1);
  assert.equal(ctx.tomorrowLoad.taskCount, 1);
  assert.equal(ctx.tomorrowLoad.plannedMinutes, 55);
  assert.equal(ctx.nextRecommendedTask?.title, 'Electrostatics: Gauss Law 8 NCERT Examples');

  // Syllabus, mocks, commitments, avoidance, setbacks
  assert.equal(ctx.syllabusProgress.bySubject.length, 3);
  assert.equal(ctx.syllabusProgress.weakHighYieldChapters[0]?.chapter, 'Electrostatics & Capacitance');
  assert.equal(ctx.recentMocks.length, 1);
  assert.equal(ctx.upcomingMockSignals.length, 1);
  assert.equal(ctx.recentCommitments[0]?.accepted, true);
  assert.equal(ctx.avoidancePatterns.some((p) => p.subject === 'Physics' && p.maxPostponeCount === 2), true);
  assert.equal(ctx.previousSetbacks.length, 2);
  assert.equal(ctx.previousSetbacks.some((s) => s.category === 'conceptual_difficulty'), true);
  assert.equal(ctx.previousSetbacks.some((s) => s.category === 'lack_of_time'), true);
});

test('classifySetbackReason recognizes all 8 setback categories across English, Hinglish, and Hindi', () => {
  assert.equal(classifySetbackReason('2 ghante reels aur phone scroll kar diya'), 'distraction');
  assert.equal(classifySetbackReason('Gauss Law numericals samajh nahi aa rahe'), 'conceptual_difficulty');
  assert.equal(classifySetbackReason('Ran out of time today, time nahi mila'), 'lack_of_time');
  assert.equal(classifySetbackReason('Bahut thakan aur neend aa rahi hai, low energy'), 'low_energy');
  assert.equal(classifySetbackReason('Too many tasks planned, overloaded schedule'), 'unrealistic_workload');
  assert.equal(classifySetbackReason('Kept putting off Physics, mann nahi kar raha'), 'avoidance');
  assert.equal(classifySetbackReason('Unexpected guests came and coaching ran late'), 'schedule_change');
  assert.equal(classifySetbackReason('I missed today task'), 'unknown');
});

test('analyzeMentorTurn selects accurate modes and intents across all 8 Phase 2 scenarios + unknown setback inquiry', () => {
  const baseCtx = buildMentorContextPacket({
    profile: BASE_PROFILE,
    todayDate: '2026-11-28',
    tasks: BASE_TASKS,
    syllabus: BASE_SYLLABUS,
    recentMocks: BASE_MOCKS,
    messages: BASE_MESSAGES,
    language: 'hinglish',
  });

  // 1. All tasks completed -> Celebration
  const allDoneTasks: StudyTask[] = [
    { ...BASE_TASKS[1], status: 'completed' },
    { ...BASE_TASKS[2], status: 'completed' },
    { ...BASE_TASKS[3], status: 'completed' },
  ];
  const allDoneCtx = buildMentorContextPacket({
    profile: BASE_PROFILE,
    todayDate: '2026-11-28',
    tasks: allDoneTasks,
    syllabus: BASE_SYLLABUS,
  });
  const s1 = analyzeMentorTurn('Aaj ke saare tasks complete ho gaye!', allDoneCtx);
  assert.equal(s1.recommendedMode, 'celebration');
  assert.equal(s1.detectedIntent, 'all_tasks_done');

  // 2. Misses one task due to lack of time -> realistic adjustment (no re-asking why)
  const s2 = analyzeMentorTurn('GOC PYQs miss ho gaya kyunki aaj school ke baad time nahi mila.', baseCtx);
  assert.equal(s2.recommendedMode, 'replanning');
  assert.equal(s2.detectedSetbackReason, 'lack_of_time');
  assert.equal(s2.needsReasonInquiry, false);

  // 3. Struggles with Physics -> Strategy (teaching/practice, NOT timetable)
  const s3 = analyzeMentorTurn('Physics Electrostatics ke numericals samajh nahi aa rahe, kaise solve karoon?', baseCtx);
  assert.equal(s3.recommendedMode, 'strategy');
  assert.equal(s3.detectedIntent, 'subject_struggle');
  assert.equal(s3.shouldOfferReplan, false);

  // 4. Misses 3 days before a mock -> Replanning
  const s4 = analyzeMentorTurn('I missed 3 days of study and have a mock test on Sunday.', baseCtx);
  assert.equal(s4.recommendedMode, 'replanning');
  assert.equal(s4.detectedIntent, 'missed_days_replan');
  assert.equal(s4.shouldOfferReplan, true);

  // 5. Repeatedly avoids difficult subject -> Accountability
  const s5 = analyzeMentorTurn('Aaj phir se Physics skip kar diya, baar baar taal raha hoon.', baseCtx);
  assert.equal(s5.recommendedMode, 'accountability');
  assert.equal(s5.detectedIntent, 'repeated_avoidance');

  // 6. Overwhelmed -> Support (reduce workload & restart)
  const s6 = analyzeMentorTurn('Bahut overwhelmed feel ho raha hai, lagta hai kuch nahi ho paa raha.', baseCtx);
  assert.equal(s6.recommendedMode, 'support');
  assert.equal(s6.detectedIntent, 'overwhelmed');

  // 7. Changes available study time -> Replanning
  const s7 = analyzeMentorTurn('Today I only have 2 hours to study instead of 5 hours.', baseCtx);
  assert.equal(s7.recommendedMode, 'replanning');
  assert.equal(s7.detectedIntent, 'time_change');
  assert.equal(s7.shouldOfferReplan, true);

  // 8. Asks what to study next -> grounded in current tasks & priorities
  const s8 = analyzeMentorTurn('What should I study next for the next 35 minutes?', baseCtx);
  assert.equal(s8.detectedIntent, 'what_next');
  assert.ok(['strategy', 'accountability'].includes(s8.recommendedMode));

  // Extra (Objective 3): Missed task with UNKNOWN reason -> ask why before rescheduling
  const sUnknown = analyzeMentorTurn('I missed my Chemistry task today.', baseCtx);
  assert.equal(sUnknown.needsReasonInquiry, true);
  assert.equal(sUnknown.detectedIntent, 'task_missed_unknown_reason');
  assert.equal(sUnknown.shouldOfferReplan, false);
});

test('sanitizeRecoveryPlan caps today workload realistically for available hours and low energy', () => {
  const overloadedPlan: RecoveryPlanResult = {
    mentorExplanation: 'Let us do all 4 blocks today.',
    prioritizedToday: [
      { title: 'Task 1', subject: 'Physics', type: 'practice', priority: 'high', durationMin: 60, reason: 'Mock critical' },
      { title: 'Task 2', subject: 'Biology', type: 'revision', priority: 'high', durationMin: 50, reason: 'High yield' },
      { title: 'Task 3', subject: 'Chemistry', type: 'practice', priority: 'medium', durationMin: 60, reason: 'Extra practice' },
      { title: 'Task 4', subject: 'Physics', type: 'learn', priority: 'low', durationMin: 60, reason: 'Long lecture' },
    ],
    deferred: [],
    dropped: [],
    immediateFirstStep: {
      title: 'Task 1',
      subject: 'Physics',
      durationMin: 30,
      taskType: 'practice',
      startsInLabel: 'Start now',
    },
  };

  // 2 hours + low energy => cap = 2 * 60 * 0.75 = 90 minutes
  const sanitized = sanitizeRecoveryPlan(overloadedPlan, {
    availableHoursToday: 2,
    energyLevel: 'low',
  });

  const totalToday = sanitized.prioritizedToday.reduce((s, t) => s + t.durationMin, 0);
  assert.ok(totalToday <= 90, `Expected <= 90 min, got ${totalToday}`);
  assert.equal(sanitized.prioritizedToday.length, 1);
  assert.equal(sanitized.deferred.length, 3);
});

test('applyRecoveryPlan avoids overloading tomorrow by spilling excess deferred tasks to day+2', () => {
  const existing: StudyTask[] = [
    // Tomorrow already has 160 min booked; student dailyHours = 3 => cap = 153 min
    {
      id: 'tmrw-existing-1',
      date: '2026-11-29',
      title: 'Existing Bio Revision',
      subject: 'Biology',
      type: 'revision',
      priority: 'high',
      durationMin: 80,
      status: 'pending',
    },
    {
      id: 'tmrw-existing-2',
      date: '2026-11-29',
      title: 'Existing Chem PYQs',
      subject: 'Chemistry',
      type: 'practice',
      priority: 'high',
      durationMin: 80,
      status: 'pending',
    },
    {
      id: 'backlog-1',
      date: '2026-11-26',
      title: 'Backlog Physics Sheet',
      subject: 'Physics',
      type: 'practice',
      priority: 'medium',
      durationMin: 45,
      status: 'pending',
    },
    {
      id: 'backlog-2',
      date: '2026-11-27',
      title: 'Backlog Chem Notes',
      subject: 'Chemistry',
      type: 'revision',
      priority: 'low',
      durationMin: 45,
      status: 'pending',
    },
  ];

  const recovery: RecoveryPlanResult = {
    mentorExplanation: 'Kept today light and spaced deferred items.',
    prioritizedToday: [
      { title: 'High-yield Gauss Law 10 PYQs', subject: 'Physics', type: 'practice', priority: 'high', durationMin: 35, reason: 'Mock focus' },
    ],
    deferred: [
      { taskId: 'backlog-1', title: 'Backlog Physics Sheet', subject: 'Physics', reason: 'Lower priority than mock prep' },
      { taskId: 'backlog-2', title: 'Backlog Chem Notes', subject: 'Chemistry', reason: 'Spaced out cleanly' },
    ],
    dropped: [],
    immediateFirstStep: {
      title: 'High-yield Gauss Law 10 PYQs',
      subject: 'Physics',
      durationMin: 35,
      taskType: 'practice',
      startsInLabel: 'Start now',
    },
  };

  const result = applyRecoveryPlan(existing, recovery, '2026-11-28', 3);
  const b1 = result.find((t) => t.id === 'backlog-1');
  const b2 = result.find((t) => t.id === 'backlog-2');

  // Tomorrow (2026-11-29) is already at 160 min > 153 min cap, so both deferred items must spill to 2026-11-30!
  assert.equal(b1?.date, '2026-11-30');
  assert.equal(b2?.date, '2026-11-30');
});
