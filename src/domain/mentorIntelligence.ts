import {
  addDays,
  computeDailyProgress,
  computeSyllabusStats,
  computeWeeklyConsistency,
  getBacklogTasks,
  selectNextActionableTask,
} from './paceEngine.ts';
import type {
  BreakSession,
  LanguageMode,
  MentorMessage,
  MentorMode,
  MockTestResult,
  RecoveryPlanResult,
  SessionEventSummary,
  StudentProfile,
  StudySession,
  StudySessionRecord,
  StudyTask,
  Subject,
  SyllabusTopic,
  TaskPriority,
  TaskType,
} from '../types/pace.ts';
import {
  computeBreakTiming,
  computeDailySessionSummary,
  computeSessionTiming,
} from './studySession.ts';

export type SetbackReason =
  | 'distraction'
  | 'conceptual_difficulty'
  | 'lack_of_time'
  | 'low_energy'
  | 'unrealistic_workload'
  | 'avoidance'
  | 'schedule_change'
  | 'unknown';

export const SETBACK_REASON_OPTIONS: {
  id: Exclude<SetbackReason, 'unknown'>;
  label: string;
}[] = [
  { id: 'distraction', label: 'Distraction' },
  { id: 'conceptual_difficulty', label: 'Tough concept' },
  { id: 'lack_of_time', label: 'Lack of time' },
  { id: 'low_energy', label: 'Low energy' },
  { id: 'unrealistic_workload', label: 'Too much planned' },
  { id: 'avoidance', label: 'Kept putting off' },
  { id: 'schedule_change', label: 'Schedule changed' },
];

export type MentorTurnIntent =
  | 'all_tasks_done'
  | 'overwhelmed'
  | 'time_change'
  | 'missed_days_replan'
  | 'subject_struggle'
  | 'repeated_avoidance'
  | 'what_next'
  | 'task_missed_with_reason'
  | 'task_missed_unknown_reason'
  | 'lecture_heavy_imbalance'
  | 'general_checkin';

export interface CompactTaskSummary {
  title: string;
  subject: Subject;
  type: TaskType;
  priority: TaskPriority;
  durationMin: number;
  status: StudyTask['status'];
  date?: string;
  completedMin?: number;
  postponeCount?: number;
  obstacleReason?: string;
  isCommitted?: boolean;
}

export interface AvoidancePattern {
  subject: Subject;
  postponedTasksCount: number;
  maxPostponeCount: number;
  sampleTitles: string[];
}

export interface SetbackRecord {
  title: string;
  subject: Subject;
  reason: string;
  category: SetbackReason;
}

export interface MentorContextPacket {
  student: {
    firstName: string;
    exam: string;
    examDate: string;
    daysUntilExam: number | null;
    prepLevel: string;
    dailyHours: number;
    studyRoutine: string;
    weakSubjects: Subject[];
    biggestStruggle: string;
    language: LanguageMode;
  };
  todayDate: string;
  todaySummary: {
    totalCount: number;
    completedCount: number;
    partialCount: number;
    pendingCount: number;
    deferredCount: number;
    plannedMinutes: number;
    completedMinutes: number;
    completionPercent: number;
    allTodayTasksDone: boolean;
  };
  tasksByStatus: {
    completed: CompactTaskSummary[];
    inProgress: CompactTaskSummary[];
    pending: CompactTaskSummary[];
    partial: CompactTaskSummary[];
    deferred: CompactTaskSummary[];
    missedBacklog: CompactTaskSummary[];
  };
  tomorrowLoad: {
    date: string;
    taskCount: number;
    plannedMinutes: number;
    topTitles: string[];
  };
  nextRecommendedTask: CompactTaskSummary | null;
  syllabusProgress: {
    overallPercent: number | null;
    bySubject: {
      subject: Subject;
      progressPercent: number;
      weakCount: number;
      revision: number;
      notStarted: number;
    }[];
    weakHighYieldChapters: {
      subject: Subject;
      chapter: string;
      status: SyllabusTopic['status'];
      weightage: SyllabusTopic['weightage'];
    }[];
  };
  recentMocks: {
    date: string;
    title: string;
    totalScore: number;
    physics: number;
    chemistry: number;
    biology: number;
    weakNotes?: string;
  }[];
  upcomingMockSignals: string[];
  recentCommitments: {
    title: string;
    subject: Subject;
    durationMin: number;
    accepted: boolean;
  }[];
  avoidancePatterns: AvoidancePattern[];
  previousSetbacks: SetbackRecord[];
  weeklyBalance: {
    activeDaysCount: number;
    completedTasksCount: number;
    lectureHeavyWarning: boolean;
    learnMin: number;
    practiceMin: number;
    revisionMin: number;
  };
  studySessionContext?: {
    activeSession: {
      state: StudySession['state'];
      subject?: Subject;
      topic: string;
      goal: string;
      plannedMin: number;
      elapsedMin: number;
      remainingMin: number;
      taskTitle?: string;
    } | null;
    activeBreak: {
      state: BreakSession['state'];
      remainingMin: number;
    } | null;
    todayRecordedMinutes: number;
    todaySessionCount: number;
    recentSessions: {
      date: string;
      subject?: Subject;
      topic: string;
      plannedMin: number;
      actualMin: number;
      status: StudySessionRecord['status'];
      outcome?: StudySessionRecord['outcome'];
      reflection?: string;
    }[];
    lastSessionEvent: SessionEventSummary | null;
  };
}

export interface MentorTurnAnalysis {
  recommendedMode: MentorMode;
  detectedIntent: MentorTurnIntent;
  detectedSetbackReason: SetbackReason;
  mentionsMissedOrSkipped: boolean;
  needsReasonInquiry: boolean;
  shouldOfferReplan: boolean;
  mentionedSubjects: Subject[];
  guidanceNotes: string[];
}

export function daysBetweenDates(fromDate: string, toDate: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fromDate) || !/^\d{4}-\d{2}-\d{2}$/.test(toDate)) {
    return null;
  }
  const [fy, fm, fd] = fromDate.split('-').map(Number);
  const [ty, tm, td] = toDate.split('-').map(Number);
  const fromUtc = Date.UTC(fy, fm - 1, fd);
  const toUtc = Date.UTC(ty, tm - 1, td);
  return Math.round((toUtc - fromUtc) / (1000 * 60 * 60 * 24));
}

export function classifySetbackReason(rawText: string): SetbackReason {
  const text = (rawText || '').toLowerCase();
  if (!text.trim()) return 'unknown';

  // 1. Schedule change (unexpected events, guests, travel, extra classes, family work, fever/sick)
  if (
    /\b(schedule chang|unexpected|guest|mehman|travel|family|emergency|extra class|coaching ran late|school ran late|power cut|light chali|hospital|doctor)\b/i.test(
      text,
    ) ||
    /(अचानक|मेहमान|एक्स्ट्रा क्लास|शेड्यूल बदल)/.test(rawText)
  ) {
    return 'schedule_change';
  }

  // 2. Distraction (phone, reels, youtube, insta, scroll, friends)
  if (
    /\b(distract|phone|reel|reels|insta|instagram|youtube|scroll|scrolling|mobile|whatsapp|game|gaming|lost focus|focus toot|dhyaan bhatak|bhatak)\b/i.test(
      text,
    ) ||
    /(ध्यान भटक|फोन|रील्स|इंस्टा|स्क्रॉल)/.test(rawText)
  ) {
    return 'distraction';
  }

  // 3. Conceptual difficulty (confusing, don't understand, stuck on numericals/concept)
  if (
    /\b(don'?t understand|do not understand|not understanding|confus|samajh nahi|samajh ni|concept|conceptual|stuck on|numericals? nahi|tough lag|hard lag|difficult|doubt|formula apply|derivations?)\b/i.test(
      text,
    ) ||
    /(समझ नहीं|कठिन|मुश्किल|अटक|न्यूमेरिकल|कॉन्सेप्ट)/.test(rawText)
  ) {
    return 'conceptual_difficulty';
  }

  // 4. Low energy (tired, sleepy, exhausted, headache, fever, sick, drained, burnout)
  if (
    /\b(tired|sleepy|exhaust|low energy|drained|burnout|burnt out|thak|thakan|neend|fever|bukhar|sick|unwell|headache|sar dard|energy nahi)\b/i.test(
      text,
    ) ||
    /(थक|थकान|नींद|बुखार|एनर्जी नहीं|सिर दर्द|तबीयत)/.test(rawText)
  ) {
    return 'low_energy';
  }

  // 5. Unrealistic workload (too much planned, overloaded, huge backlog, impossible target)
  if (
    /\b(too much|overloaded|unrealistic|too heavy|too many tasks|zyada plan|bahut zyada|itna sara|over-?planned)\b/i.test(
      text,
    ) ||
    /(बहुत ज़्यादा|बहुत ज्यादा|ओवरलोड)/.test(rawText)
  ) {
    return 'unrealistic_workload';
  }

  // 6. Lack of time (ran out of time, short on time, no time, time nahi mila, busy)
  if (
    /\b(lack of time|short on time|ran out of time|no time|enough time|time nahi|waqt nahi|samay nahi|kam time|only \d+(\.\d+)?\s*(hr|hrs|hour|hours|ghante)|sirf \d+(\.\d+)?\s*(hr|hrs|hour|hours|ghante)|busy)\b/i.test(
      text,
    ) ||
    /(समय नहीं|टाइम नहीं|वक्त नहीं|कम समय)/.test(rawText)
  ) {
    return 'lack_of_time';
  }

  // 7. Avoidance (putting off, procrastinating, avoiding, didn't feel like, mann nahi)
  if (
    /\b(avoid|avoiding|procrastinat|put off|putting off|postpon|skipping|kept delaying|mann nahi|man nahi|darr lag|dar lag|scared of|don'?t feel like|not feeling like|bhaag raha)\b/i.test(
      text,
    ) ||
    /(टाल|मन नहीं|डर लग|बच रहा|प्रोक्रैस्टिनेट)/.test(rawText)
  ) {
    return 'avoidance';
  }

  return 'unknown';
}

function compactTask(task: StudyTask, includeDate = false): CompactTaskSummary {
  const item: CompactTaskSummary = {
    title: task.title,
    subject: task.subject,
    type: task.type,
    priority: task.priority,
    durationMin: task.durationMin,
    status: task.status,
  };
  if (includeDate) item.date = task.date;
  if (typeof task.completedMin === 'number' && task.completedMin > 0) {
    item.completedMin = task.completedMin;
  }
  if (typeof task.postponeCount === 'number' && task.postponeCount > 0) {
    item.postponeCount = task.postponeCount;
  }
  if (task.obstacleReason?.trim()) {
    item.obstacleReason = task.obstacleReason.trim();
  }
  if (task.isCommitted) {
    item.isCommitted = true;
  }
  return item;
}

export function buildMentorContextPacket(input: {
  profile?: Partial<StudentProfile> | null;
  todayDate: string;
  tasks?: StudyTask[];
  todayTasks?: StudyTask[];
  backlogTasks?: StudyTask[];
  tomorrowTasks?: StudyTask[];
  syllabus?: SyllabusTopic[];
  weakTopics?: SyllabusTopic[];
  recentMocks?: MockTestResult[];
  messages?: MentorMessage[];
  language?: LanguageMode;
  activeSession?: StudySession | null;
  activeBreak?: BreakSession | null;
  sessionHistory?: StudySessionRecord[];
  lastSessionEvent?: SessionEventSummary | null;
  nowMs?: number;
}): MentorContextPacket {
  const todayDate = input.todayDate;
  const tomorrowDate = addDays(todayDate, 1);

  // Merge available task sources cleanly without duplicating by id
  const taskMap = new Map<string, StudyTask>();
  for (const list of [input.tasks, input.todayTasks, input.backlogTasks, input.tomorrowTasks]) {
    if (!Array.isArray(list)) continue;
    for (const t of list) {
      if (t && t.id && !taskMap.has(t.id)) {
        taskMap.set(t.id, t);
      }
    }
  }
  // Handle anonymous tasks without ids (e.g., minimal API payloads)
  const anonymousTasks: StudyTask[] = [];
  for (const list of [input.tasks, input.todayTasks, input.backlogTasks, input.tomorrowTasks]) {
    if (!Array.isArray(list)) continue;
    for (const t of list) {
      if (t && !t.id) anonymousTasks.push(t);
    }
  }
  const allTasks = [...taskMap.values(), ...anonymousTasks];

  const todayAll = allTasks.filter((t) => t.date === todayDate);
  // If caller passed todayTasks explicitly without dates, treat them as today
  const effectiveToday =
    todayAll.length > 0
      ? todayAll
      : (input.todayTasks ?? []).map((t) => ({ ...t, date: t.date || todayDate }));

  const progress = computeDailyProgress(effectiveToday, todayDate);
  const completedToday = effectiveToday.filter((t) => t.status === 'completed');
  const inProgressToday = effectiveToday.filter((t) => t.status === 'in_progress');
  const pendingToday = effectiveToday.filter((t) => t.status === 'pending');
  const partialToday = effectiveToday.filter((t) => t.status === 'partial');
  const deferredToday = effectiveToday.filter((t) => t.status === 'deferred');

  const computedBacklog = getBacklogTasks(allTasks, todayDate);
  const backlogList =
    computedBacklog.length > 0
      ? computedBacklog
      : (input.backlogTasks ?? []).filter((t) => t.status !== 'completed');

  const tomorrowAll = allTasks.filter(
    (t) => t.date === tomorrowDate && t.status !== 'completed',
  );
  const tomorrowPlannedMinutes = tomorrowAll.reduce((sum, t) => sum + (t.durationMin || 0), 0);

  const nextActionable = selectNextActionableTask(effectiveToday, todayDate);

  // Syllabus summary
  const syllabusList = Array.isArray(input.syllabus) ? input.syllabus : [];
  const syllabusStats = syllabusList.length > 0 ? computeSyllabusStats(syllabusList) : null;
  const weakSource =
    syllabusStats && syllabusStats.weakTopics.length > 0
      ? syllabusStats.weakTopics
      : Array.isArray(input.weakTopics)
        ? input.weakTopics
        : [];

  // Mock tests (sorted chronologically, last 3)
  const mocks = Array.isArray(input.recentMocks)
    ? [...input.recentMocks]
        .sort((a, b) => (a.date || '').localeCompare(b.date || ''))
        .slice(-3)
        .map((m) => ({
          date: m.date,
          title: m.title,
          totalScore: m.totalScore,
          physics: m.physics,
          chemistry: m.chemistry,
          biology: m.biology,
          ...(m.weakNotes?.trim() ? { weakNotes: m.weakNotes.trim() } : {}),
        }))
    : [];

  // Upcoming mock signals ONLY from real tasks (never fabricated)
  const upcomingMockSignals = allTasks
    .filter(
      (t) =>
        t.date >= todayDate &&
        t.status !== 'completed' &&
        (t.type === 'mock_review' || /\b(mock|part[- ]?test|full[- ]?test|test)\b/i.test(t.title)),
    )
    .slice(0, 4)
    .map((t) => `${t.date}: ${t.title}`);

  // Recent commitments from conversation history + active committed task
  const recentCommitments: MentorContextPacket['recentCommitments'] = [];
  if (Array.isArray(input.messages)) {
    for (const msg of [...input.messages].reverse()) {
      if (msg.role === 'mentor' && msg.suggestedCommitment) {
        recentCommitments.push({
          title: msg.suggestedCommitment.title,
          subject: msg.suggestedCommitment.subject,
          durationMin: msg.suggestedCommitment.durationMin,
          accepted: Boolean(msg.commitmentAccepted),
        });
        if (recentCommitments.length >= 4) break;
      }
    }
  }

  // Repeated avoidance patterns by subject (postponeCount >= 2 or multiple postponed tasks)
  const avoidanceMap = new Map<Subject, { count: number; maxPostpone: number; titles: string[] }>();
  for (const t of allTasks) {
    if (t.status === 'completed') continue;
    const pCount = t.postponeCount ?? 0;
    const isDeferredOrPostponed = pCount >= 1 || t.status === 'deferred';
    if (!isDeferredOrPostponed) continue;

    const current = avoidanceMap.get(t.subject) ?? { count: 0, maxPostpone: 0, titles: [] };
    current.count += 1;
    current.maxPostpone = Math.max(current.maxPostpone, pCount);
    if (current.titles.length < 3 && !current.titles.includes(t.title)) {
      current.titles.push(t.title);
    }
    avoidanceMap.set(t.subject, current);
  }
  const avoidancePatterns: AvoidancePattern[] = [];
  for (const [subject, data] of avoidanceMap.entries()) {
    if (data.maxPostpone >= 2 || data.count >= 2) {
      avoidancePatterns.push({
        subject,
        postponedTasksCount: data.count,
        maxPostponeCount: data.maxPostpone,
        sampleTitles: data.titles,
      });
    }
  }

  // Previous setback reasons recorded on tasks
  const previousSetbacks: SetbackRecord[] = allTasks
    .filter((t) => Boolean(t.obstacleReason?.trim()))
    .slice(0, 6)
    .map((t) => ({
      title: t.title,
      subject: t.subject,
      reason: t.obstacleReason!.trim(),
      category: classifySetbackReason(t.obstacleReason!),
    }));

  // Weekly consistency / balance
  const weekly = computeWeeklyConsistency(allTasks, input.recentMocks ?? [], todayDate);

  const profile = input.profile ?? {};
  const firstName = (profile.name || '').trim().split(/\s+/)[0] || '';
  const examDate = profile.examDate || '';

  return {
    student: {
      firstName,
      exam: profile.exam || 'NEET UG',
      examDate,
      daysUntilExam: examDate ? daysBetweenDates(todayDate, examDate) : null,
      prepLevel: profile.prepLevel || '',
      dailyHours: typeof profile.dailyHours === 'number' ? profile.dailyHours : 5,
      studyRoutine: profile.studyRoutine || '',
      weakSubjects: Array.isArray(profile.weakSubjects) ? profile.weakSubjects : [],
      biggestStruggle: profile.biggestStruggle || '',
      language: input.language ?? profile.language ?? 'hinglish',
    },
    todayDate,
    todaySummary: {
      ...progress,
      allTodayTasksDone:
        progress.totalCount > 0 &&
        progress.completedCount === progress.totalCount &&
        progress.pendingCount === 0 &&
        progress.partialCount === 0,
    },
    tasksByStatus: {
      completed: completedToday.slice(0, 8).map((t) => compactTask(t)),
      inProgress: inProgressToday.slice(0, 4).map((t) => compactTask(t)),
      pending: pendingToday.slice(0, 8).map((t) => compactTask(t)),
      partial: partialToday.slice(0, 6).map((t) => compactTask(t)),
      deferred: deferredToday.slice(0, 6).map((t) => compactTask(t)),
      missedBacklog: backlogList.slice(0, 10).map((t) => compactTask(t, true)),
    },
    tomorrowLoad: {
      date: tomorrowDate,
      taskCount: tomorrowAll.length,
      plannedMinutes: tomorrowPlannedMinutes,
      topTitles: tomorrowAll.slice(0, 4).map((t) => t.title),
    },
    nextRecommendedTask: nextActionable ? compactTask(nextActionable) : null,
    syllabusProgress: {
      overallPercent: syllabusStats ? syllabusStats.overallPercent : null,
      bySubject: syllabusStats
        ? syllabusStats.bySubject.map((s) => ({
            subject: s.subject,
            progressPercent: s.progressPercent,
            weakCount: s.weakCount,
            revision: s.revision,
            notStarted: s.notStarted,
          }))
        : [],
      weakHighYieldChapters: weakSource.slice(0, 8).map((w) => ({
        subject: w.subject,
        chapter: w.chapter,
        status: w.status,
        weightage: w.weightage,
      })),
    },
    recentMocks: mocks,
    upcomingMockSignals,
    recentCommitments,
    avoidancePatterns,
    previousSetbacks,
    weeklyBalance: {
      activeDaysCount: weekly.activeDaysCount,
      completedTasksCount: weekly.completedTasksCount,
      lectureHeavyWarning: weekly.lectureHeavyWarning,
      learnMin: weekly.typeBreakdown.learn,
      practiceMin: weekly.typeBreakdown.practice,
      revisionMin: weekly.typeBreakdown.revision,
    },
    ...(input.activeSession !== undefined ||
    input.activeBreak !== undefined ||
    Array.isArray(input.sessionHistory) ||
    input.lastSessionEvent !== undefined
      ? (() => {
          const nowMs = input.nowMs ?? Date.now();
          const history = Array.isArray(input.sessionHistory) ? input.sessionHistory : [];
          const todaySessions = computeDailySessionSummary(history, todayDate);
          const activeSnap = input.activeSession
            ? computeSessionTiming(input.activeSession, nowMs)
            : null;
          const breakSnap = input.activeBreak
            ? computeBreakTiming(input.activeBreak, nowMs)
            : null;
          return {
            studySessionContext: {
              activeSession:
                input.activeSession && activeSnap
                  ? {
                      state: input.activeSession.state,
                      subject: input.activeSession.subject,
                      topic: input.activeSession.topic,
                      goal: input.activeSession.goal,
                      plannedMin: Math.round(input.activeSession.plannedDurationSec / 60),
                      elapsedMin: Math.round(activeSnap.elapsedSec / 60),
                      remainingMin: Math.round(activeSnap.remainingSec / 60),
                      taskTitle: input.activeSession.taskTitle,
                    }
                  : null,
              activeBreak:
                input.activeBreak && breakSnap
                  ? {
                      state: input.activeBreak.state,
                      remainingMin: Math.round(breakSnap.remainingSec / 60),
                    }
                  : null,
              todayRecordedMinutes: todaySessions.recordedMinutes,
              todaySessionCount: todaySessions.sessionCount,
              recentSessions: history.slice(0, 4).map((r) => ({
                date: r.date,
                subject: r.subject,
                topic: r.topic,
                plannedMin: Math.round(r.plannedDurationSec / 60),
                actualMin: Math.round(r.actualStudySec / 60),
                status: r.status,
                outcome: r.outcome,
                ...(r.reflection ? { reflection: r.reflection } : {}),
              })),
              lastSessionEvent: input.lastSessionEvent ?? null,
            },
          };
        })()
      : {}),
  };
}

function extractMentionedSubjects(text: string): Subject[] {
  const subjects: Subject[] = [];
  if (/\b(physics|electrostatics|gauss|rotational|mechanics|optics|kinematics|thermodynamics|current electricity|magnetism|फिजिक्स|भौतिकी)\b/i.test(text)) {
    subjects.push('Physics');
  }
  if (/\b(chemistry|organic|inorganic|physical chem|goc|equilibrium|hydrocarbons|bonding|केमिस्ट्री|रसायन)\b/i.test(text)) {
    subjects.push('Chemistry');
  }
  if (/\b(biology|bio|genetics|reproduction|physiology|biotech|ecology|ncert bio|बायोलॉजी|जीव विज्ञान)\b/i.test(text)) {
    subjects.push('Biology');
  }
  return subjects;
}

export function analyzeMentorTurn(
  userMessage: string,
  context: MentorContextPacket,
): MentorTurnAnalysis {
  const text = (userMessage || '').trim();
  const lower = text.toLowerCase();
  const mentionedSubjects = extractMentionedSubjects(text);
  const detectedSetbackReason = classifySetbackReason(text);

  const mentionsAllDone =
    /\b(completed all|finished all|all tasks done|done with all|sara ho gaya|saare tasks? ho gaye|sab complete|sab ho gaya|aaj ke planned tasks ho gaye|finished everything|completed today'?s)\b/i.test(
      lower,
    ) || /(सारे टास्क हो गए|सब पूरा हो गया|आज का सारा हो गया)/.test(text);

  const mentionsOverwhelmed =
    /\b(overwhelmed|can'?t cope|too much pressure|panicking|panic|anxious|stressed out|breaking down|giving up|give up|sab bigad|dimag kharab|bahut pressure|nahi ho paa raha|nahi ho pa raha|hopeless|exhausted and can'?t)\b/i.test(
      lower,
    ) || /(ओवरव्हेल्म|घबराहट|दबाव|टूट रहा|कुछ नहीं हो पा रहा)/.test(text);

  const mentionsMultiDayMissOrMockCrunch =
    /\b(missed \d+ days|didn'?t study for \d+ days|not studied for \d+ days|\d+\s*din se padhai nahi|teen din se|3 din se|2 din se|backlog piled|replan|reorganize|mock test (is )?(on|in) )\b/i.test(
      lower,
    ) || /(दिन से पढ़ाई नहीं|रीप्लान|बैकलॉग बढ़)/.test(text);

  const mentionsTimeChange =
    /\b(only have \d+|have only \d+|sirf \d+(\.\d+)?\s*(hr|hrs|hour|hours|ghante)|aaj sirf \d+|today i only have|time changed|schedule changed|available time|cut down to \d+|free for \d+|bas \d+(\.\d+)?\s*(hr|hrs|hour|hours|ghante))\b/i.test(
      lower,
    ) || /(आज सिर्फ \d+|समय बदल गया|घंटे ही हैं)/.test(text);

  const mentionsWhatNext =
    /\b(what should i study next|what next|what to study now|kya padh(oo|u)n|ab kya padhu|next \d+\s*min|agla kya|next task|where should i start)\b/i.test(
      lower,
    ) || /(अब क्या पढ़ूँ|अगले .* मिनट में क्या|क्या शुरू करूँ)/.test(text);

  const mentionsSubjectStruggle =
    (mentionedSubjects.length > 0 || /\b(numericals?|concept|chapter|topic|questions? nahi ban|solve nahi ho)\b/i.test(lower)) &&
    (/\b(struggl|tough|hard|difficult|confus|samajh nahi|samajh ni|nahi ban|stuck on|unable to solve|weak in|problem in|explain|teach|how to solve|kaise solve|how do i study|approach)\b/i.test(
      lower,
    ) ||
      /(समझ नहीं|कठिन|हल नहीं|कैसे सॉल्व|समझा दो)/.test(text));

  const mentionsAvoidanceExplicit =
    /\b(avoid|avoiding|keep skipping|kept skipping|postponing again|postponed again|putting off|delaying again|scrolled|wasted \d+ hours|phir se skip|baar baar taal|taal raha|phir taal)\b/i.test(
      lower,
    ) || /(बार-बार टाल|फिर से छोड़ दिया|स्क्रॉल कर दिया)/.test(text);

  const mentionsLectureHeavy =
    /\b(watched \d+ lectures|only watching lectures|zero pyq|no pyq|no practice|ek bhi pyq nahi|sirf lecture|questions nahi lagaye)\b/i.test(
      lower,
    ) || /(सिर्फ लेक्चर|एक भी PYQ नहीं)/.test(text);

  const mentionsMissedOrSkipped =
    /\b(miss(ed)?|skip(ped)?|couldn'?t finish|could not finish|didn'?t finish|did not finish|didn'?t complete|not done|left pending|nahi hua|nahi kar paay|nahi ho paya|nahi ho paa|complete nahi|poora nahi|pura nahi|reh gaya|reh gayi|chhoot gaya|chhoot gayi|defer|postponed)\b/i.test(
      lower,
    ) || /(छूट गया|नहीं हो पाया|नहीं कर पाया|अधूरा रह गया|पूरा नहीं|रह गया)/.test(text);

  const avoidanceMatchesMentionedSubject =
    mentionedSubjects.some((subj) =>
      context.avoidancePatterns.some((p) => p.subject === subj && p.maxPostponeCount >= 2),
    );

  // Determine whether student missed/skipped a task WITHOUT stating why
  const hasKnownReasonInMessage = detectedSetbackReason !== 'unknown';
  const needsReasonInquiry =
    mentionsMissedOrSkipped &&
    !hasKnownReasonInMessage &&
    !mentionsOverwhelmed &&
    !mentionsMultiDayMissOrMockCrunch &&
    !mentionsTimeChange &&
    !mentionsAvoidanceExplicit;

  // Priority-ordered deterministic mode & intent classification
  // 1. Genuine Celebration: all tasks done (confirmed by message or 100% today completion)
  if (
    (mentionsAllDone && (context.todaySummary.completedCount > 0 || context.todaySummary.allTodayTasksDone)) ||
    (context.todaySummary.allTodayTasksDone && !mentionsOverwhelmed && !mentionsTimeChange && !mentionsMissedOrSkipped && !mentionsSubjectStruggle && !mentionsWhatNext)
  ) {
    return {
      recommendedMode: 'celebration',
      detectedIntent: 'all_tasks_done',
      detectedSetbackReason: 'unknown',
      mentionsMissedOrSkipped: false,
      needsReasonInquiry: false,
      shouldOfferReplan: false,
      mentionedSubjects,
      guidanceNotes: [
        'Recognize the exact tasks completed today from context (name them specifically) without exaggerated or generic praise.',
        'Protect rest and avoid piling extra heavy work onto a completed day; offer a calm 2-minute reflection or light preview of tomorrow if helpful.',
      ],
    };
  }

  // 2. Support: overwhelmed / anxious / discouraged
  if (mentionsOverwhelmed) {
    return {
      recommendedMode: 'support',
      detectedIntent: 'overwhelmed',
      detectedSetbackReason:
        detectedSetbackReason === 'unknown' ? 'unrealistic_workload' : detectedSetbackReason,
      mentionsMissedOrSkipped,
      needsReasonInquiry: false,
      shouldOfferReplan: context.tasksByStatus.missedBacklog.length >= 2 || context.tasksByStatus.pending.length >= 3,
      mentionedSubjects,
      guidanceNotes: [
        'Respond calmly and empathetically without pretending to feel what they feel or giving generic motivational speeches.',
        'Immediately reduce perceived workload: pause lower-priority tasks and propose ONE tiny, concrete 20–25 min restart step from their actual tasks.',
      ],
    };
  }

  // 3. Replanning: multi-day miss before mock OR explicit study time / schedule change
  if (mentionsMultiDayMissOrMockCrunch) {
    return {
      recommendedMode: 'replanning',
      detectedIntent: 'missed_days_replan',
      detectedSetbackReason:
        detectedSetbackReason === 'unknown' ? 'schedule_change' : detectedSetbackReason,
      mentionsMissedOrSkipped: true,
      needsReasonInquiry: false,
      shouldOfferReplan: true,
      mentionedSubjects,
      guidanceNotes: [
        'Do NOT blindly shift all missed tasks forward or overload tomorrow.',
        'Prioritize high-yield / mock-relevant chapters, explicitly name what to defer or drop, briefly explain the trade-off, and give ONE clear immediate step.',
        'Set shouldOpenReplan = true so the student can also review the structured Recovery Plan sheet.',
      ],
    };
  }

  if (mentionsTimeChange) {
    return {
      recommendedMode: 'replanning',
      detectedIntent: 'time_change',
      detectedSetbackReason: 'lack_of_time',
      mentionsMissedOrSkipped,
      needsReasonInquiry: false,
      shouldOfferReplan: true,
      mentionedSubjects,
      guidanceNotes: [
        'Acknowledge the changed study hours immediately and adapt today’s actual pending tasks to fit comfortably inside the new available time (leaving buffer).',
        'Name which 1–2 highest-priority tasks stay today, which lower-priority task defers without overloading tomorrow, and give ONE immediate first step.',
        'Set shouldOpenReplan = true so they can apply the revised plan if they wish.',
      ],
    };
  }

  // 4. Accountability: explicit repeated avoidance OR scrolling/postponement pattern on a repeatedly postponed subject
  if (
    mentionsAvoidanceExplicit ||
    (avoidanceMatchesMentionedSubject && mentionsMissedOrSkipped && !mentionsSubjectStruggle)
  ) {
    return {
      recommendedMode: 'accountability',
      detectedIntent: 'repeated_avoidance',
      detectedSetbackReason:
        detectedSetbackReason === 'unknown' ? 'avoidance' : detectedSetbackReason,
      mentionsMissedOrSkipped: true,
      needsReasonInquiry: false,
      shouldOfferReplan: false,
      mentionedSubjects,
      guidanceNotes: [
        'Name the repeated postponement/avoidance pattern calmly and factually using context (zero shame, zero guilt, zero lecturing).',
        'Briefly check the real friction (conceptual fear vs distraction vs task size) and establish ONE realistic, small, time-boxed commitment right now.',
      ],
    };
  }

  // 5. Strategy: struggling conceptually with a subject (e.g., Physics) OR lecture-heavy study imbalance
  if (mentionsSubjectStruggle) {
    return {
      recommendedMode: 'strategy',
      detectedIntent: 'subject_struggle',
      detectedSetbackReason: 'conceptual_difficulty',
      mentionsMissedOrSkipped,
      needsReasonInquiry: false,
      shouldOfferReplan: false,
      mentionedSubjects,
      guidanceNotes: [
        'Do NOT respond with another timetable or schedule shuffle.',
        'Act as a study mentor/coach: offer a clear mini-explanation, step-by-step solving method, or targeted 3–5 question NCERT/PYQ practice approach for the exact topic they are stuck on.',
        'Invite them to try one concrete small step (20–30 min) or ask which exact sub-concept trips them up.',
      ],
    };
  }

  if (mentionsLectureHeavy || (context.weeklyBalance.lectureHeavyWarning && /\b(study|method|effective|score|marks|improve|strategy)\b/i.test(lower))) {
    return {
      recommendedMode: 'strategy',
      detectedIntent: 'lecture_heavy_imbalance',
      detectedSetbackReason: 'unknown',
      mentionsMissedOrSkipped,
      needsReasonInquiry: false,
      shouldOfferReplan: false,
      mentionedSubjects,
      guidanceNotes: [
        'Address the passive-learning vs active-recall imbalance directly and constructively (e.g., swap the next lecture block for 15–20 timed PYQs or NCERT recall).',
        'Propose one concrete active-practice step tied to their current chapter.',
      ],
    };
  }

  // 6. Missed a task with explicit reason (e.g., lack of time, low energy, distraction)
  if (mentionsMissedOrSkipped && hasKnownReasonInMessage) {
    const modeForReason: MentorMode =
      detectedSetbackReason === 'lack_of_time' ||
      detectedSetbackReason === 'schedule_change' ||
      detectedSetbackReason === 'unrealistic_workload'
        ? 'replanning'
        : detectedSetbackReason === 'distraction' || detectedSetbackReason === 'avoidance'
          ? 'accountability'
          : 'support';

    return {
      recommendedMode: modeForReason,
      detectedIntent: 'task_missed_with_reason',
      detectedSetbackReason,
      mentionsMissedOrSkipped: true,
      needsReasonInquiry: false,
      shouldOfferReplan: modeForReason === 'replanning',
      mentionedSubjects,
      guidanceNotes: [
        `The student already shared the reason (${detectedSetbackReason.replace(/_/g, ' ')}). Do NOT ask why again.`,
        'Respond constructively with a realistic adjustment that fits their remaining time/energy without overloading tomorrow, and end with one clear next step.',
      ],
    };
  }

  // 7. Missed/skipped/deferred task with UNKNOWN reason -> understand before rescheduling
  if (needsReasonInquiry) {
    return {
      recommendedMode: 'support',
      detectedIntent: 'task_missed_unknown_reason',
      detectedSetbackReason: 'unknown',
      mentionsMissedOrSkipped: true,
      needsReasonInquiry: true,
      shouldOfferReplan: false,
      mentionedSubjects,
      guidanceNotes: [
        'CRITICAL: The student did NOT say why the task was missed/unfinished. Do NOT assume laziness and do NOT blindly reschedule yet.',
        'Ask naturally in 1 brief, non-judgmental question what got in the way (e.g., ran short on time, tough concept, low energy, or distraction) before deciding whether to simplify, teach, or move it.',
      ],
    };
  }

  // 8. "What should I study next?" -> use actual current tasks and priorities
  if (mentionsWhatNext) {
    const mode: MentorMode =
      context.avoidancePatterns.some(
        (p) => p.subject === context.nextRecommendedTask?.subject && p.maxPostponeCount >= 2,
      )
        ? 'accountability'
        : 'strategy';

    return {
      recommendedMode: mode,
      detectedIntent: 'what_next',
      detectedSetbackReason: 'unknown',
      mentionsMissedOrSkipped: false,
      needsReasonInquiry: false,
      shouldOfferReplan: false,
      mentionedSubjects,
      guidanceNotes: [
        'Ground your recommendation strictly in their ACTUAL pending/committed tasks and priorities from today’s plan (and weak chapters/upcoming mock if present in context).',
        'Name the exact task, realistic duration, and brief reason why it comes next, and propose it as suggestedCommitment.',
      ],
    };
  }

  // 9. Context-driven fallback when message is a general check-in
  if (context.avoidancePatterns.some((p) => p.maxPostponeCount >= 2)) {
    return {
      recommendedMode: 'accountability',
      detectedIntent: 'general_checkin',
      detectedSetbackReason,
      mentionsMissedOrSkipped,
      needsReasonInquiry: false,
      shouldOfferReplan: false,
      mentionedSubjects,
      guidanceNotes: [
        'Stay grounded in today’s actual tasks and note any repeatedly postponed task gently without shaming.',
      ],
    };
  }

  if (context.tasksByStatus.missedBacklog.length >= 3) {
    return {
      recommendedMode: 'replanning',
      detectedIntent: 'general_checkin',
      detectedSetbackReason,
      mentionsMissedOrSkipped,
      needsReasonInquiry: false,
      shouldOfferReplan: true,
      mentionedSubjects,
      guidanceNotes: [
        'Acknowledge the real pending backlog calmly and keep today focused on the highest-priority realistic step.',
      ],
    };
  }

  return {
    recommendedMode: 'support',
    detectedIntent: 'general_checkin',
    detectedSetbackReason,
    mentionsMissedOrSkipped,
    needsReasonInquiry: false,
    shouldOfferReplan: false,
    mentionedSubjects,
    guidanceNotes: [
      'Respond naturally in the student’s language using only verified context from their plan and end with one realistic next step.',
    ],
  };
}

/**
 * Post-processes an AI-generated recovery plan so today's prioritized workload
 * strictly respects the student's available hours and energy level. Any overflow
 * tasks are moved transparently into `deferred` instead of overloading today.
 */
export function sanitizeRecoveryPlan(
  plan: RecoveryPlanResult,
  options: { availableHoursToday: number; energyLevel: 'low' | 'medium' | 'high' },
): RecoveryPlanResult {
  const validSubjects: Subject[] = ['Physics', 'Chemistry', 'Biology'];
  const validTypes: TaskType[] = ['learn', 'practice', 'revision', 'mock_review'];
  const validPriorities: TaskPriority[] = ['high', 'medium', 'low'];

  const safeHours = Math.min(10, Math.max(0.75, Number(options.availableHoursToday) || 3));
  const capRatio = options.energyLevel === 'low' ? 0.75 : 0.85;
  const maxTodayMinutes = Math.max(30, Math.round(safeHours * 60 * capRatio));

  const normalizedPrioritized = (Array.isArray(plan.prioritizedToday) ? plan.prioritizedToday : [])
    .filter((item) => item && typeof item.title === 'string' && item.title.trim().length > 0)
    .map((item) => ({
      title: item.title.trim(),
      subject: (validSubjects.includes(item.subject) ? item.subject : 'Physics') as Subject,
      type: (validTypes.includes(item.type) ? item.type : 'practice') as TaskType,
      priority: (validPriorities.includes(item.priority) ? item.priority : 'high') as TaskPriority,
      durationMin: Math.min(90, Math.max(15, Math.round(Number(item.durationMin) || 35))),
      reason: String(item.reason || 'High priority for your current target.').trim(),
    }));

  const keptToday: RecoveryPlanResult['prioritizedToday'] = [];
  const overflowDeferred: RecoveryPlanResult['deferred'] = [];
  let runningMinutes = 0;

  for (const item of normalizedPrioritized) {
    if (keptToday.length === 0) {
      // Always keep at least one concrete task, clamped to fit the available window
      const clampedDuration = Math.min(item.durationMin, maxTodayMinutes);
      keptToday.push({ ...item, durationMin: Math.max(15, clampedDuration) });
      runningMinutes += Math.max(15, clampedDuration);
      continue;
    }

    if (runningMinutes + item.durationMin <= maxTodayMinutes) {
      keptToday.push(item);
      runningMinutes += item.durationMin;
    } else {
      overflowDeferred.push({
        title: item.title,
        subject: item.subject,
        reason: `Deferred to keep today within your realistic ${maxTodayMinutes}-min focus cap (${options.energyLevel} energy).`,
      });
    }
  }

  const existingDeferred = (Array.isArray(plan.deferred) ? plan.deferred : [])
    .filter((d) => d && typeof d.title === 'string' && d.title.trim().length > 0)
    .map((d) => ({
      ...(d.taskId ? { taskId: String(d.taskId) } : {}),
      title: d.title.trim(),
      subject: (validSubjects.includes(d.subject) ? d.subject : 'Physics') as Subject,
      reason: String(d.reason || 'Deferred to protect today’s high-priority blocks.').trim(),
    }));

  const existingDropped = (Array.isArray(plan.dropped) ? plan.dropped : [])
    .filter((d) => d && typeof d.title === 'string' && d.title.trim().length > 0)
    .map((d) => ({
      ...(d.taskId ? { taskId: String(d.taskId) } : {}),
      title: d.title.trim(),
      subject: (validSubjects.includes(d.subject) ? d.subject : 'Physics') as Subject,
      reason: String(d.reason || 'Consciously dropped to avoid backlog overwhelm.').trim(),
    }));

  const firstKept = keptToday[0];
  const rawFirst = plan.immediateFirstStep;
  const immediateFirstStep: RecoveryPlanResult['immediateFirstStep'] =
    rawFirst && typeof rawFirst.title === 'string' && rawFirst.title.trim()
      ? {
          title: rawFirst.title.trim(),
          subject: (validSubjects.includes(rawFirst.subject)
            ? rawFirst.subject
            : firstKept?.subject ?? 'Physics') as Subject,
          durationMin: Math.min(
            maxTodayMinutes,
            Math.max(15, Math.min(60, Math.round(Number(rawFirst.durationMin) || 25))),
          ),
          taskType: (validTypes.includes(rawFirst.taskType)
            ? rawFirst.taskType
            : firstKept?.type ?? 'practice') as TaskType,
          startsInLabel: String(rawFirst.startsInLabel || 'Start right now').trim(),
        }
      : {
          title: firstKept?.title ?? 'Focused 25-min NCERT & PYQ Restart Block',
          subject: firstKept?.subject ?? 'Physics',
          durationMin: Math.min(35, firstKept?.durationMin ?? 25),
          taskType: firstKept?.type ?? 'practice',
          startsInLabel: 'Start right now',
        };

  return {
    mentorExplanation: String(
      plan.mentorExplanation ||
        'Prioritized only your highest-impact tasks for today’s real time window and spread lower-priority work out so tomorrow stays manageable.',
    ).trim(),
    prioritizedToday: keptToday,
    deferred: [...existingDeferred, ...overflowDeferred],
    dropped: existingDropped,
    immediateFirstStep,
  };
}
