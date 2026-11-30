import type {
  CheckInKind,
  CheckInPreferences,
  MentorMode,
  MockTestResult,
  RecoveryPlanResult,
  StudyTask,
  Subject,
  SyllabusStatus,
  SyllabusTopic,
  TaskPriority,
  TaskType,
} from '../types/pace';

export function formatLocalDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(dateStr: string, offsetDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + offsetDays);
  return formatLocalDate(dt);
}

export function parseTimeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

export function isWithinQuietHours(
  nowMinutes: number,
  quietStart: string,
  quietEnd: string,
): boolean {
  const start = parseTimeToMinutes(quietStart);
  const end = parseTimeToMinutes(quietEnd);
  if (start === end) return false;
  if (start < end) {
    return nowMinutes >= start && nowMinutes < end;
  }
  // Overnight quiet hours (e.g., 22:30 to 06:30)
  return nowMinutes >= start || nowMinutes < end;
}

export interface DailyProgressSummary {
  totalCount: number;
  completedCount: number;
  partialCount: number;
  pendingCount: number;
  deferredCount: number;
  plannedMinutes: number;
  completedMinutes: number;
  completionPercent: number;
}

export function computeDailyProgress(
  tasks: StudyTask[],
  dateStr: string,
): DailyProgressSummary {
  const dayTasks = tasks.filter((t) => t.date === dateStr && t.status !== 'deferred');
  const deferredCount = tasks.filter((t) => t.date === dateStr && t.status === 'deferred').length;
  const completedCount = dayTasks.filter((t) => t.status === 'completed').length;
  const partialCount = dayTasks.filter((t) => t.status === 'partial').length;
  const pendingCount = dayTasks.filter(
    (t) => t.status === 'pending' || t.status === 'in_progress',
  ).length;

  const plannedMinutes = dayTasks.reduce((sum, t) => sum + t.durationMin, 0);
  const completedMinutes = dayTasks.reduce((sum, t) => {
    if (t.status === 'completed') return sum + t.durationMin;
    if (t.status === 'partial') {
      return sum + (t.completedMin ?? Math.round(t.durationMin * 0.5));
    }
    return sum;
  }, 0);

  const completionPercent =
    plannedMinutes > 0
      ? Math.min(100, Math.round((completedMinutes / plannedMinutes) * 100))
      : 0;

  return {
    totalCount: dayTasks.length,
    completedCount,
    partialCount,
    pendingCount,
    deferredCount,
    plannedMinutes,
    completedMinutes,
    completionPercent,
  };
}

const PRIORITY_RANK: Record<TaskPriority, number> = {
  high: 0,
  medium: 1,
  low: 2,
};

export function selectNextActionableTask(
  tasks: StudyTask[],
  dateStr: string,
): StudyTask | null {
  const candidates = tasks.filter(
    (t) =>
      t.date === dateStr &&
      (t.status === 'in_progress' || t.status === 'pending' || t.status === 'partial'),
  );
  if (candidates.length === 0) return null;

  return [...candidates].sort((a, b) => {
    if (a.status === 'in_progress' && b.status !== 'in_progress') return -1;
    if (b.status === 'in_progress' && a.status !== 'in_progress') return 1;
    if (a.isCommitted && !b.isCommitted) return -1;
    if (b.isCommitted && !a.isCommitted) return 1;
    return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
  })[0];
}

export function getBacklogTasks(tasks: StudyTask[], todayStr: string): StudyTask[] {
  return tasks.filter(
    (t) =>
      t.date < todayStr &&
      (t.status === 'pending' || t.status === 'partial' || t.status === 'in_progress'),
  );
}

export interface SubjectSyllabusStat {
  subject: Subject;
  total: number;
  notStarted: number;
  learning: number;
  practice: number;
  revision: number;
  weakCount: number;
  progressPercent: number;
}

export function computeSyllabusStats(topics: SyllabusTopic[]): {
  bySubject: SubjectSyllabusStat[];
  overallPercent: number;
  weakTopics: SyllabusTopic[];
  needsRevisionCount: number;
} {
  const subjects: Subject[] = ['Physics', 'Chemistry', 'Biology'];
  const weight: Record<SyllabusStatus, number> = {
    not_started: 0,
    learning: 0.35,
    practice: 0.7,
    revision: 1,
  };

  const bySubject = subjects.map((subject) => {
    const list = topics.filter((t) => t.subject === subject);
    const total = list.length;
    const notStarted = list.filter((t) => t.status === 'not_started').length;
    const learning = list.filter((t) => t.status === 'learning').length;
    const practice = list.filter((t) => t.status === 'practice').length;
    const revision = list.filter((t) => t.status === 'revision').length;
    const weakCount = list.filter((t) => t.isWeak).length;
    const score = list.reduce((sum, t) => sum + weight[t.status], 0);
    const progressPercent = total > 0 ? Math.round((score / total) * 100) : 0;

    return {
      subject,
      total,
      notStarted,
      learning,
      practice,
      revision,
      weakCount,
      progressPercent,
    };
  });

  const totalScore = topics.reduce((sum, t) => sum + weight[t.status], 0);
  const overallPercent =
    topics.length > 0 ? Math.round((totalScore / topics.length) * 100) : 0;

  const weakTopics = topics.filter((t) => t.isWeak);
  const needsRevisionCount = topics.filter(
    (t) => t.status === 'learning' || t.status === 'practice',
  ).length;

  return {
    bySubject,
    overallPercent,
    weakTopics,
    needsRevisionCount,
  };
}

export interface WeeklyConsistencyDay {
  date: string;
  label: string;
  plannedMin: number;
  completedMin: number;
  ratio: number;
}

export interface WeeklyConsistencyReport {
  days: WeeklyConsistencyDay[];
  activeDaysCount: number;
  completedTasksCount: number;
  partialTasksCount: number;
  pendingTasksCount: number;
  typeBreakdown: Record<TaskType, number>;
  lectureHeavyWarning: boolean;
  latestMockScore: number | null;
  mockDelta: number | null;
}

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function computeWeeklyConsistency(
  tasks: StudyTask[],
  mockTests: MockTestResult[],
  todayStr: string,
): WeeklyConsistencyReport {
  const days: WeeklyConsistencyDay[] = [];
  for (let i = 6; i >= 0; i--) {
    const date = addDays(todayStr, -i);
    const [y, m, d] = date.split('-').map(Number);
    const label = DAY_LABELS[new Date(y, m - 1, d).getDay()];
    const summary = computeDailyProgress(tasks, date);
    days.push({
      date,
      label,
      plannedMin: summary.plannedMinutes,
      completedMin: summary.completedMinutes,
      ratio:
        summary.plannedMinutes > 0
          ? Math.min(1, summary.completedMinutes / summary.plannedMinutes)
          : 0,
    });
  }

  const weekStart = addDays(todayStr, -6);
  const weekTasks = tasks.filter((t) => t.date >= weekStart && t.date <= todayStr);
  const completedTasksCount = weekTasks.filter((t) => t.status === 'completed').length;
  const partialTasksCount = weekTasks.filter((t) => t.status === 'partial').length;
  const pendingTasksCount = weekTasks.filter(
    (t) => t.status === 'pending' || t.status === 'in_progress',
  ).length;
  const activeDaysCount = days.filter((d) => d.completedMin > 0).length;

  const typeBreakdown: Record<TaskType, number> = {
    learn: 0,
    practice: 0,
    revision: 0,
    mock_review: 0,
  };
  for (const t of weekTasks) {
    if (t.status === 'completed' || t.status === 'partial') {
      typeBreakdown[t.type] +=
        t.status === 'completed'
          ? t.durationMin
          : (t.completedMin ?? Math.round(t.durationMin * 0.5));
    }
  }

  const totalStudiedMin =
    typeBreakdown.learn +
    typeBreakdown.practice +
    typeBreakdown.revision +
    typeBreakdown.mock_review;
  const lectureHeavyWarning =
    totalStudiedMin >= 90 && typeBreakdown.learn / totalStudiedMin > 0.65;

  const sortedMocks = [...mockTests].sort((a, b) => a.date.localeCompare(b.date));
  const latestMockScore =
    sortedMocks.length > 0 ? sortedMocks[sortedMocks.length - 1].totalScore : null;
  const mockDelta =
    sortedMocks.length >= 2
      ? sortedMocks[sortedMocks.length - 1].totalScore -
        sortedMocks[sortedMocks.length - 2].totalScore
      : null;

  return {
    days,
    activeDaysCount,
    completedTasksCount,
    partialTasksCount,
    pendingTasksCount,
    typeBreakdown,
    lectureHeavyWarning,
    latestMockScore,
    mockDelta,
  };
}

export interface ActiveCheckInPrompt {
  kind: CheckInKind;
  title: string;
  prompt: string;
  scheduledTime: string;
  key: string;
}

export function evaluateProactiveCheckIn(
  prefs: CheckInPreferences,
  tasks: StudyTask[],
  todayStr: string,
  nowMinutes: number,
  completedCheckInsToday: string[],
): ActiveCheckInPrompt | null {
  if (!prefs.enabled) return null;
  if (isWithinQuietHours(nowMinutes, prefs.quietHoursStart, prefs.quietHoursEnd)) {
    return null;
  }

  const nextTask = selectNextActionableTask(tasks, todayStr);
  const progress = computeDailyProgress(tasks, todayStr);

  const orderedKinds: CheckInKind[] = ['evening', 'followup', 'milestone', 'morning'];
  for (const kind of orderedKinds) {
    const slot = prefs.slots[kind];
    if (!slot || !slot.enabled) continue;

    const slotMinutes = parseTimeToMinutes(slot.time);
    const key = `${todayStr}:${kind}`;
    if (completedCheckInsToday.includes(key)) continue;

    // Trigger if within a 3-hour window after the agreed check-in time
    if (nowMinutes >= slotMinutes && nowMinutes <= slotMinutes + 180) {
      if (kind === 'morning') {
        return {
          kind,
          key,
          scheduledTime: slot.time,
          title: 'Morning planning check-in',
          prompt: `Ready to lock today's ${progress.totalCount || 3} priorities? Tell PACE your real energy and hours today.`,
        };
      }
      if (kind === 'milestone') {
        return {
          kind,
          key,
          scheduledTime: slot.time,
          title: 'Mid-day milestone check-in',
          prompt: nextTask
            ? `How is "${nextTask.title}" going? Done, partway through, or stuck somewhere?`
            : `Quick pulse check — how has the first half of your study day gone?`,
        };
      }
      if (kind === 'followup') {
        return {
          kind,
          key,
          scheduledTime: slot.time,
          title: 'Task follow-up',
          prompt: nextTask
            ? `We agreed on "${nextTask.title}". Did you get to start it, or did something get in the way?`
            : `Checking in on today's remaining study block — need to adjust anything?`,
        };
      }
      return {
        kind: 'evening',
        key,
        scheduledTime: slot.time,
        title: 'Evening reflection',
        prompt: `You logged ${progress.completedMinutes} mins today. Let's do a calm 2-minute wrap-up and keep tomorrow realistic.`,
      };
    }
  }

  return null;
}

export function applyRecoveryPlan(
  existingTasks: StudyTask[],
  recovery: RecoveryPlanResult,
  todayStr: string,
  dailyHours = 5,
): StudyTask[] {
  const tomorrowStr = addDays(todayStr, 1);
  const dayAfterStr = addDays(todayStr, 2);
  const dayThreeStr = addDays(todayStr, 3);
  const dailyCapacityMin = Math.max(90, Math.round(dailyHours * 60 * 0.85));

  const deferredTitles = new Set(recovery.deferred.map((d) => d.title.toLowerCase()));
  const deferredIds = new Set(recovery.deferred.map((d) => d.taskId).filter(Boolean));
  const droppedTitles = new Set(recovery.dropped.map((d) => d.title.toLowerCase()));
  const droppedIds = new Set(recovery.dropped.map((d) => d.taskId).filter(Boolean));

  const preserved: StudyTask[] = [];
  const toDefer: { task: StudyTask; reason?: string }[] = [];

  for (const task of existingTasks) {
    if (task.status === 'completed') {
      preserved.push(task);
      continue;
    }

    const matchesDrop =
      droppedIds.has(task.id) || droppedTitles.has(task.title.toLowerCase());
    if (matchesDrop) {
      // Consciously dropped per recovery trade-off
      continue;
    }

    const matchesDefer =
      deferredIds.has(task.id) || deferredTitles.has(task.title.toLowerCase());
    if (matchesDefer) {
      const reason =
        recovery.deferred.find(
          (d) => d.taskId === task.id || d.title.toLowerCase() === task.title.toLowerCase(),
        )?.reason ?? task.notes;
      toDefer.push({ task, reason });
      continue;
    }

    // Move stale uncompleted tasks for today or earlier out of today into realistic future slots
    if (task.date <= todayStr) {
      toDefer.push({
        task,
        reason: task.notes ?? 'Deferred during backlog recovery to keep today realistic.',
      });
    } else {
      preserved.push(task);
    }
  }

  // Track already-scheduled minutes on upcoming days so tomorrow is never overloaded
  const plannedByDay: Record<string, number> = {
    [tomorrowStr]: 0,
    [dayAfterStr]: 0,
    [dayThreeStr]: 0,
  };
  for (const t of preserved) {
    if (t.status !== 'completed' && t.date in plannedByDay) {
      plannedByDay[t.date] += t.durationMin;
    }
  }

  // Schedule higher-priority deferred items earlier while respecting daily capacity
  const sortedDeferred = [...toDefer].sort(
    (a, b) => PRIORITY_RANK[a.task.priority] - PRIORITY_RANK[b.task.priority],
  );

  const scheduledDeferred: StudyTask[] = sortedDeferred.map(({ task, reason }) => {
    let targetDate = tomorrowStr;
    if (plannedByDay[tomorrowStr] + task.durationMin <= dailyCapacityMin) {
      targetDate = tomorrowStr;
    } else if (plannedByDay[dayAfterStr] + task.durationMin <= dailyCapacityMin) {
      targetDate = dayAfterStr;
    } else {
      targetDate = dayThreeStr;
    }
    plannedByDay[targetDate] = (plannedByDay[targetDate] ?? 0) + task.durationMin;

    return {
      ...task,
      date: targetDate,
      status: 'deferred',
      notes:
        targetDate === tomorrowStr
          ? reason
          : `${reason ? `${reason} ` : ''}(Scheduled for ${targetDate} so tomorrow stays realistic.)`,
    };
  });

  // Insert newly prioritized tasks for today
  const newTodayTasks: StudyTask[] = recovery.prioritizedToday.map((item, idx) => ({
    id: `recovery-${Date.now()}-${idx}`,
    date: todayStr,
    title: item.title,
    subject: item.subject,
    type: item.type,
    priority: item.priority,
    durationMin: item.durationMin,
    status: 'pending',
    notes: item.reason,
    isCommitted: idx === 0,
  }));

  return [...newTodayTasks, ...scheduledDeferred, ...preserved];
}

export function detectMentorModeHint(
  tasks: StudyTask[],
  todayStr: string,
): MentorMode {
  const backlog = getBacklogTasks(tasks, todayStr);
  const repeatedPostponed = tasks.some(
    (t) => (t.postponeCount ?? 0) >= 2 && t.status !== 'completed',
  );
  const todayProgress = computeDailyProgress(tasks, todayStr);

  if (todayProgress.totalCount > 0 && todayProgress.completionPercent >= 80) {
    return 'celebration';
  }
  if (backlog.length >= 3) {
    return 'replanning';
  }
  if (repeatedPostponed) {
    return 'accountability';
  }

  const weekStart = addDays(todayStr, -6);
  const recentDone = tasks.filter(
    (t) => t.date >= weekStart && (t.status === 'completed' || t.status === 'partial'),
  );
  const learnMins = recentDone
    .filter((t) => t.type === 'learn')
    .reduce((s, t) => s + t.durationMin, 0);
  const totalMins = recentDone.reduce((s, t) => s + t.durationMin, 0);
  if (totalMins >= 90 && learnMins / totalMins > 0.65) {
    return 'strategy';
  }

  return 'support';
}

export interface ValidationResult {
  valid: boolean;
  error?: string;
}

export function validateTaskInput(input: {
  title: string;
  durationMin: number;
  subject: string;
}): ValidationResult {
  if (!input.title || input.title.trim().length < 3) {
    return { valid: false, error: 'Enter a clear task title (at least 3 characters).' };
  }
  if (!['Physics', 'Chemistry', 'Biology'].includes(input.subject)) {
    return { valid: false, error: 'Select a valid NEET subject.' };
  }
  if (!Number.isFinite(input.durationMin) || input.durationMin < 10 || input.durationMin > 240) {
    return { valid: false, error: 'Duration must be between 10 and 240 minutes.' };
  }
  return { valid: true };
}

export function validateMockScoreInput(input: {
  title: string;
  physics: number;
  chemistry: number;
  biology: number;
}): ValidationResult {
  if (!input.title || input.title.trim().length < 2) {
    return { valid: false, error: 'Enter a name for this mock test.' };
  }
  if (input.physics < -45 || input.physics > 180 || !Number.isFinite(input.physics)) {
    return { valid: false, error: 'Physics score must be between -45 and 180.' };
  }
  if (input.chemistry < -45 || input.chemistry > 180 || !Number.isFinite(input.chemistry)) {
    return { valid: false, error: 'Chemistry score must be between -45 and 180.' };
  }
  if (input.biology < -90 || input.biology > 360 || !Number.isFinite(input.biology)) {
    return { valid: false, error: 'Biology score must be between -90 and 360.' };
  }
  return { valid: true };
}

export function cycleSyllabusStatus(current: SyllabusStatus): SyllabusStatus {
  const order: SyllabusStatus[] = ['not_started', 'learning', 'practice', 'revision'];
  const idx = order.indexOf(current);
  return order[(idx + 1) % order.length];
}

export function buildCheckInPrefsFromStyle(
  style: string | undefined,
  base: CheckInPreferences,
): CheckInPreferences {
  const lower = (style ?? '').toLowerCase();
  if (lower.includes('light')) {
    return {
      ...base,
      enabled: false,
      slots: {
        morning: { ...base.slots.morning, enabled: false },
        milestone: { ...base.slots.milestone, enabled: false },
        followup: { ...base.slots.followup, enabled: false },
        evening: { ...base.slots.evening, enabled: false },
      },
    };
  }
  if (lower.includes('active')) {
    return {
      ...base,
      enabled: true,
      slots: {
        morning: { ...base.slots.morning, enabled: true },
        milestone: { ...base.slots.milestone, enabled: true },
        followup: { ...base.slots.followup, enabled: true },
        evening: { ...base.slots.evening, enabled: true },
      },
    };
  }
  // Balanced (Morning + Evening check-ins)
  return {
    ...base,
    enabled: true,
    slots: {
      morning: { ...base.slots.morning, enabled: true },
      milestone: { ...base.slots.milestone, enabled: false },
      followup: { ...base.slots.followup, enabled: false },
      evening: { ...base.slots.evening, enabled: true },
    },
  };
}

export function buildFallbackStarterPlan(
  profile: {
    name: string;
    dailyHours: number;
    weakSubjects: Subject[];
    language: 'hinglish' | 'english' | 'hindi';
  },
  startDate: string,
): {
  mentorSummary: string;
  tasks: StudyTask[];
  firstCommitment: {
    title: string;
    subject: Subject;
    durationMin: number;
    taskType: TaskType;
    startsInLabel: string;
  };
} {
  const focusSubject: Subject = profile.weakSubjects[0] ?? 'Physics';
  const secondarySubjects: Subject[] = (['Biology', 'Chemistry', 'Physics'] as Subject[]).filter(
    (s) => s !== focusSubject,
  );
  const s2 = secondarySubjects[0] ?? 'Biology';
  const s3 = secondarySubjects[1] ?? 'Chemistry';

  // Cap daily block durations realistically so low dailyHours stays comfortable
  const shortBlock = profile.dailyHours <= 3 ? 25 : 30;
  const stdBlock = profile.dailyHours <= 3 ? 35 : 40;

  const subjectStarters: Record<Subject, { day0: string; day1: string; day2: string }> = {
    Physics: {
      day0: 'Physics: Core Concept + 6 Solved NCERT Examples (Starter Block)',
      day1: 'Physics: 15 High-Yield NEET PYQs (Untimed Accuracy Focus)',
      day2: 'Physics: Formula Sheet + Mistake Review (20-min Recall)',
    },
    Chemistry: {
      day0: 'Chemistry: NCERT Key Concepts + 10 Foundation Questions',
      day1: 'Chemistry: 20 NEET PYQs on Current Chapter',
      day2: 'Chemistry: Exceptions & Reaction Summary Revision',
    },
    Biology: {
      day0: 'Biology: Active NCERT Reading + Diagram Highlights (8 Pages)',
      day1: 'Biology: 30 NCERT-Line MCQs & Statement Questions',
      day2: 'Biology: Quick Recall & Weak Points Revision',
    },
  };

  const tasks: StudyTask[] = [
    // Day 0 (Today)
    {
      id: `fallback-d0-0`,
      date: startDate,
      title: subjectStarters[focusSubject].day0,
      subject: focusSubject,
      type: 'learn',
      priority: 'high',
      durationMin: shortBlock,
      status: 'pending',
      scheduledSlot: 'First block',
      notes: 'Keep it light — finish just this short block first so starting feels easy.',
      isCommitted: true,
    },
    {
      id: `fallback-d0-1`,
      date: startDate,
      title: subjectStarters[s2].day0,
      subject: s2,
      type: 'revision',
      priority: 'medium',
      durationMin: stdBlock,
      status: 'pending',
      scheduledSlot: 'Second block',
    },
    // Day 1 (Tomorrow)
    {
      id: `fallback-d1-0`,
      date: addDays(startDate, 1),
      title: subjectStarters[focusSubject].day1,
      subject: focusSubject,
      type: 'practice',
      priority: 'high',
      durationMin: stdBlock,
      status: 'pending',
      scheduledSlot: 'Focus block',
    },
    {
      id: `fallback-d1-1`,
      date: addDays(startDate, 1),
      title: subjectStarters[s3].day0,
      subject: s3,
      type: 'learn',
      priority: 'medium',
      durationMin: stdBlock,
      status: 'pending',
      scheduledSlot: 'Second block',
    },
    // Day 2 (Day after)
    {
      id: `fallback-d2-0`,
      date: addDays(startDate, 2),
      title: subjectStarters[focusSubject].day2,
      subject: focusSubject,
      type: 'revision',
      priority: 'high',
      durationMin: shortBlock,
      status: 'pending',
      scheduledSlot: 'Recall block',
    },
    {
      id: `fallback-d2-1`,
      date: addDays(startDate, 2),
      title: subjectStarters[s2].day1,
      subject: s2,
      type: 'practice',
      priority: 'medium',
      durationMin: stdBlock,
      status: 'pending',
      scheduledSlot: 'Practice block',
    },
  ];

  const name = profile.name.trim() || 'Aspirant';
  const mentorSummary =
    profile.language === 'hindi'
      ? `${name}, AI प्लान जनरेटर अभी व्यस्त था, इसलिए मैंने आपके ${profile.dailyHours} घंटे के हिसाब से एक रियलिस्टिक 3-दिन का स्टार्टर प्लान तैयार कर दिया है। अभी बस ${focusSubject} के पहले ${shortBlock} मिनट से शुरू करते हैं — आप बाद में कभी भी PACE से इसे कस्टमाइज़ कर सकते हैं।`
      : profile.language === 'english'
        ? `${name}, since AI plan generation was briefly busy, I created a realistic 3-day starter plan tailored to your ${profile.dailyHours} daily hours and ${focusSubject} focus so you can begin right away. Start with just the first ${shortBlock}-minute block, and ask PACE to adjust anytime.`
        : `${name}, AI plan generator abhi thoda busy tha, isliye maine tumhare ${profile.dailyHours} hrs aur ${focusSubject} focus ke hisaab se ek realistic 3-day starter plan set kar diya hai. Abhi sirf pehle ${shortBlock}-min block se start karte hain — jab chaho PACE se bolkar adjust kar lena.`;

  return {
    mentorSummary,
    tasks,
    firstCommitment: {
      title: tasks[0].title,
      subject: tasks[0].subject,
      durationMin: tasks[0].durationMin,
      taskType: tasks[0].type,
      startsInLabel: 'Start right now',
    },
  };
}

