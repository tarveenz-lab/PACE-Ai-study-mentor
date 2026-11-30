import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createEmptyOnboardingState,
  createSeededDemoState,
} from '../data/neetSyllabus';
import {
  applyRecoveryPlan,
  buildCheckInPrefsFromStyle,
  cycleSyllabusStatus,
  formatLocalDate,
} from '../domain/paceEngine';
import { findMatchingTodayTaskForCommitment } from '../domain/mentorUx';
import {
  canAcceptSessionStartTap,
  cancelStudySession,
  completeBreakEarly,
  createBreakSession,
  createReadyStudySession,
  endSessionEarly,
  finalizeCompletedSessionOutcome,
  hasActiveStudySession,
  pauseBreakSession,
  pauseStudySession,
  reconcileBreakWithNow,
  reconcileSessionWithNow,
  resumeBreakSession,
  resumeStudySession,
  startBreakSession,
  startStudySession,
  type CreateSessionInput,
} from '../domain/studySession';
import type {
  BreakSession,
  CheckInKind,
  CheckInPreferences,
  LanguageMode,
  MentorMessage,
  MockTestResult,
  PaceAppState,
  RecoveryPlanResult,
  SessionEventSummary,
  SessionPreferences,
  StudentProfile,
  StudySession,
  StudySessionOutcome,
  StudyTask,
  Subject,
  SuggestedCommitment,
  SyllabusStatus,
  TaskStatus,
  VoicePreferences,
} from '../types/pace';

const STORAGE_KEY = 'pace_mentor_state_v1';

function isValidPersistedSession(raw: unknown): raw is StudySession {
  if (!raw || typeof raw !== 'object') return false;
  const s = raw as Partial<StudySession>;
  return (
    typeof s.id === 'string' &&
    typeof s.plannedDurationSec === 'number' &&
    s.plannedDurationSec > 0 &&
    typeof s.state === 'string' &&
    ['READY', 'RUNNING', 'PAUSED', 'COMPLETED', 'CANCELLED'].includes(s.state) &&
    typeof s.accumulatedStudySec === 'number'
  );
}

function isValidPersistedBreak(raw: unknown): raw is BreakSession {
  if (!raw || typeof raw !== 'object') return false;
  const b = raw as Partial<BreakSession>;
  return (
    typeof b.id === 'string' &&
    typeof b.plannedDurationSec === 'number' &&
    b.plannedDurationSec > 0 &&
    typeof b.state === 'string' &&
    ['READY', 'RUNNING', 'PAUSED', 'COMPLETED'].includes(b.state) &&
    typeof b.accumulatedSec === 'number'
  );
}

function hydrateAppState(raw: Partial<PaceAppState>, nowMs: number): PaceAppState {
  const defaults = createEmptyOnboardingState();

  let activeSession: StudySession | null = null;
  if (isValidPersistedSession(raw.activeSession)) {
    if (raw.activeSession.state === 'CANCELLED') {
      activeSession = null;
    } else if (raw.activeSession.state === 'RUNNING') {
      activeSession = reconcileSessionWithNow(raw.activeSession, nowMs).session;
    } else {
      activeSession = raw.activeSession;
    }
  }

  let activeBreak: BreakSession | null = null;
  if (isValidPersistedBreak(raw.activeBreak)) {
    if (raw.activeBreak.state === 'RUNNING') {
      activeBreak = reconcileBreakWithNow(raw.activeBreak, nowMs).breakSession;
    } else {
      activeBreak = raw.activeBreak;
    }
  }

  return {
    ...defaults,
    ...raw,
    profile: {
      ...defaults.profile,
      ...(raw.profile ?? {}),
      weakSubjects: Array.isArray(raw.profile?.weakSubjects)
        ? raw.profile.weakSubjects
        : defaults.profile.weakSubjects,
    },
    tasks: Array.isArray(raw.tasks) ? raw.tasks : defaults.tasks,
    syllabus:
      Array.isArray(raw.syllabus) && raw.syllabus.length > 0
        ? raw.syllabus
        : defaults.syllabus,
    mockTests: Array.isArray(raw.mockTests) ? raw.mockTests : defaults.mockTests,
    messages: Array.isArray(raw.messages) ? raw.messages : defaults.messages,
    checkInPrefs: {
      ...defaults.checkInPrefs,
      ...(raw.checkInPrefs ?? {}),
      frequency: raw.checkInPrefs?.frequency ?? defaults.checkInPrefs.frequency,
      notifiedKeys: Array.isArray(raw.checkInPrefs?.notifiedKeys)
        ? raw.checkInPrefs.notifiedKeys
        : [],
      slots: {
        ...defaults.checkInPrefs.slots,
        ...(raw.checkInPrefs?.slots ?? {}),
      },
    },
    voicePrefs: {
      ...defaults.voicePrefs,
      ...(raw.voicePrefs ?? {}),
    },
    completedCheckInsToday: Array.isArray(raw.completedCheckInsToday)
      ? raw.completedCheckInsToday
      : defaults.completedCheckInsToday,
    activeSession,
    activeBreak,
    sessionHistory: Array.isArray(raw.sessionHistory)
      ? raw.sessionHistory
      : defaults.sessionHistory,
    sessionPrefs: {
      ...defaults.sessionPrefs,
      ...(raw.sessionPrefs ?? {}),
    },
    lastSessionEvent: raw.lastSessionEvent ?? null,
  };
}

function loadInitialState(): { state: PaceAppState; restoredSessionOnLoad: boolean } {
  if (typeof window === 'undefined') {
    return { state: createSeededDemoState(), restoredSessionOnLoad: false };
  }

  const nowMs = Date.now();
  const params = new URLSearchParams(window.location.search);
  const autostart = params.get('autostart') === '1';

  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as Partial<PaceAppState>;
      if (parsed && parsed.profile && Array.isArray(parsed.tasks)) {
        const hydrated = hydrateAppState(parsed, nowMs);
        if (autostart && !hydrated.profile.onboarded) {
          return { state: createSeededDemoState(), restoredSessionOnLoad: false };
        }
        const restoredSessionOnLoad = Boolean(
          hydrated.activeSession &&
            (hydrated.activeSession.state === 'RUNNING' ||
              hydrated.activeSession.state === 'PAUSED' ||
              hydrated.activeSession.state === 'COMPLETED'),
        );
        return { state: hydrated, restoredSessionOnLoad };
      }
    }
  } catch {
    // Corrupted localStorage — reset cleanly
  }

  if (autostart) {
    return { state: createSeededDemoState(), restoredSessionOnLoad: false };
  }

  return { state: createEmptyOnboardingState(), restoredSessionOnLoad: false };
}

export function usePaceState() {
  const initialRef = useRef<{ state: PaceAppState; restoredSessionOnLoad: boolean } | null>(null);
  if (initialRef.current === null) {
    initialRef.current = loadInitialState();
  }

  const [state, setState] = useState<PaceAppState>(initialRef.current.state);
  const stateRef = useRef<PaceAppState>(state);
  stateRef.current = state;
  const [restoredSessionNotice, setRestoredSessionNotice] = useState<boolean>(
    initialRef.current.restoredSessionOnLoad,
  );
  const lastSessionStartTapRef = useRef<number | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }, [state]);

  const setLanguage = useCallback((language: LanguageMode) => {
    setState((prev) => ({
      ...prev,
      profile: { ...prev.profile, language },
    }));
  }, []);

  const updateProfile = useCallback((patch: Partial<StudentProfile>) => {
    setState((prev) => ({
      ...prev,
      profile: { ...prev.profile, ...patch },
    }));
  }, []);

  const completeOnboarding = useCallback(
    (
      profile: StudentProfile,
      starterTasks: StudyTask[],
      mentorSummary: string,
      firstTaskCommitment?: SuggestedCommitment,
      checkInStyle?: string,
    ) => {
      const welcomeMsg: MentorMessage = {
        id: `msg-onboard-${Date.now()}`,
        role: 'mentor',
        mode: 'support',
        language: profile.language,
        timestamp: new Date().toISOString(),
        text: mentorSummary,
        suggestedCommitment: firstTaskCommitment,
      };

      setState((prev) => ({
        ...prev,
        profile: { ...profile, onboarded: true },
        tasks: starterTasks,
        syllabus: prev.syllabus.map((t) => ({
          ...t,
          isWeak:
            profile.weakSubjects.includes(t.subject) &&
            t.weightage === 'high' &&
            ['phy-electrostatics', 'phy-rotational', 'chem-equilibrium', 'bio-genetics'].includes(t.id),
        })),
        checkInPrefs: checkInStyle
          ? buildCheckInPrefsFromStyle(checkInStyle, prev.checkInPrefs)
          : prev.checkInPrefs,
        messages: [...prev.messages, welcomeMsg],
        activeCommitmentId: starterTasks[0]?.id,
      }));
    },
    [],
  );

  const loadGuidedDemo = useCallback(() => {
    setRestoredSessionNotice(false);
    setState(createSeededDemoState());
  }, []);

  const resetToOnboarding = useCallback(() => {
    window.localStorage.removeItem(STORAGE_KEY);
    setRestoredSessionNotice(false);
    setState(createEmptyOnboardingState());
  }, []);

  const addTask = useCallback((task: Omit<StudyTask, 'id'>) => {
    const newTask: StudyTask = {
      ...task,
      id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    };
    setState((prev) => ({
      ...prev,
      tasks: [newTask, ...prev.tasks],
    }));
    return newTask;
  }, []);

  const updateTask = useCallback((taskId: string, patch: Partial<StudyTask>) => {
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === taskId ? { ...t, ...patch } : t)),
    }));
  }, []);

  const updateTaskStatus = useCallback(
    (taskId: string, status: TaskStatus, obstacleReason?: string) => {
      setState((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) => {
          if (t.id !== taskId) return t;
          const completedMin =
            status === 'completed'
              ? t.durationMin
              : status === 'partial'
                ? Math.max(10, Math.round(t.durationMin * 0.5))
                : 0;
          const postponeCount =
            status === 'deferred' && t.status !== 'deferred'
              ? (t.postponeCount ?? 0) + 1
              : t.postponeCount;
          return {
            ...t,
            status,
            completedMin,
            postponeCount,
            obstacleReason: obstacleReason ?? t.obstacleReason,
          };
        }),
      }));
    },
    [],
  );

  const deleteTask = useCallback((taskId: string) => {
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.filter((t) => t.id !== taskId),
    }));
  }, []);

  const acceptCommitment = useCallback((messageId: string, commitment: SuggestedCommitment) => {
    const todayStr = formatLocalDate(new Date());

    setState((prev) => {
      const existingMatch = findMatchingTodayTaskForCommitment(
        prev.tasks,
        commitment,
        todayStr,
      );

      if (existingMatch) {
        const updatedTasks = prev.tasks.map((t) =>
          t.id === existingMatch.id
            ? {
                ...t,
                title: commitment.title,
                durationMin: commitment.durationMin,
                type: commitment.taskType,
                priority: 'high' as const,
                status: 'in_progress' as const,
                isCommitted: true,
                scheduledSlot: commitment.startsInLabel,
                notes: 'Updated with PACE during mentoring session.',
              }
            : { ...t, isCommitted: false },
        );

        return {
          ...prev,
          tasks: updatedTasks,
          messages: prev.messages.map((m) =>
            m.id === messageId ? { ...m, commitmentAccepted: true } : m,
          ),
          activeCommitmentId: existingMatch.id,
        };
      }

      const newTask: StudyTask = {
        id: `commit-${Date.now()}`,
        date: todayStr,
        title: commitment.title,
        subject: commitment.subject,
        type: commitment.taskType,
        priority: 'high',
        durationMin: commitment.durationMin,
        status: 'in_progress',
        isCommitted: true,
        scheduledSlot: commitment.startsInLabel,
        notes: 'Agreed with PACE during mentoring session.',
      };

      return {
        ...prev,
        tasks: [newTask, ...prev.tasks.map((t) => ({ ...t, isCommitted: false }))],
        messages: prev.messages.map((m) =>
          m.id === messageId ? { ...m, commitmentAccepted: true } : m,
        ),
        activeCommitmentId: newTask.id,
      };
    });
  }, []);

  const applyBacklogRecovery = useCallback((recovery: RecoveryPlanResult) => {
    const todayStr = formatLocalDate(new Date());
    setState((prev) => {
      const nextTasks = applyRecoveryPlan(
        prev.tasks,
        recovery,
        todayStr,
        prev.profile.dailyHours,
      );
      const recoveryMsg: MentorMessage = {
        id: `msg-replan-${Date.now()}`,
        role: 'mentor',
        mode: 'replanning',
        language: prev.profile.language,
        timestamp: new Date().toISOString(),
        text: recovery.mentorExplanation,
        suggestedCommitment: recovery.immediateFirstStep,
      };
      return {
        ...prev,
        tasks: nextTasks,
        messages: [...prev.messages, recoveryMsg],
        activeCommitmentId: nextTasks[0]?.id,
      };
    });
  }, []);

  const appendMessages = useCallback((newMessages: MentorMessage[]) => {
    setState((prev) => ({
      ...prev,
      messages: [...prev.messages, ...newMessages],
    }));
  }, []);

  const cycleTopicStatus = useCallback((topicId: string) => {
    const todayStr = formatLocalDate(new Date());
    setState((prev) => ({
      ...prev,
      syllabus: prev.syllabus.map((t) =>
        t.id === topicId
          ? { ...t, status: cycleSyllabusStatus(t.status), lastStudied: todayStr }
          : t,
      ),
    }));
  }, []);

  const setTopicStatus = useCallback((topicId: string, status: SyllabusStatus) => {
    const todayStr = formatLocalDate(new Date());
    setState((prev) => ({
      ...prev,
      syllabus: prev.syllabus.map((t) =>
        t.id === topicId ? { ...t, status, lastStudied: todayStr } : t,
      ),
    }));
  }, []);

  const toggleTopicWeak = useCallback((topicId: string) => {
    setState((prev) => ({
      ...prev,
      syllabus: prev.syllabus.map((t) =>
        t.id === topicId ? { ...t, isWeak: !t.isWeak } : t,
      ),
    }));
  }, []);

  const addMockTest = useCallback((mock: Omit<MockTestResult, 'id' | 'totalScore'>) => {
    const entry: MockTestResult = {
      ...mock,
      id: `mock-${Date.now()}`,
      totalScore: mock.physics + mock.chemistry + mock.biology,
    };
    setState((prev) => ({
      ...prev,
      mockTests: [...prev.mockTests, entry],
    }));
  }, []);

  const updateCheckInPrefs = useCallback((patch: Partial<CheckInPreferences>) => {
    setState((prev) => ({
      ...prev,
      checkInPrefs: { ...prev.checkInPrefs, ...patch },
    }));
  }, []);

  const updateCheckInSlot = useCallback(
    (kind: CheckInKind, patch: { enabled?: boolean; time?: string }) => {
      setState((prev) => ({
        ...prev,
        checkInPrefs: {
          ...prev.checkInPrefs,
          slots: {
            ...prev.checkInPrefs.slots,
            [kind]: {
              ...prev.checkInPrefs.slots[kind],
              ...patch,
            },
          },
        },
      }));
    },
    [],
  );

  const dismissCheckIn = useCallback((checkInKey: string) => {
    setState((prev) => ({
      ...prev,
      completedCheckInsToday: prev.completedCheckInsToday.includes(checkInKey)
        ? prev.completedCheckInsToday
        : [...prev.completedCheckInsToday, checkInKey],
    }));
  }, []);

  const snoozeReminders = useCallback((minutes: number) => {
    const untilMs = Date.now() + Math.max(15, minutes) * 60 * 1000;
    setState((prev) => ({
      ...prev,
      checkInPrefs: {
        ...prev.checkInPrefs,
        snoozedUntilMs: untilMs,
      },
    }));
  }, []);

  const clearReminderSnooze = useCallback(() => {
    setState((prev) => ({
      ...prev,
      checkInPrefs: {
        ...prev.checkInPrefs,
        snoozedUntilMs: undefined,
      },
    }));
  }, []);

  const markReminderNotified = useCallback((reminderKey: string, nowMs: number = Date.now()) => {
    setState((prev) => {
      const existing = prev.checkInPrefs.notifiedKeys ?? [];
      if (existing.includes(reminderKey)) return prev;
      return {
        ...prev,
        checkInPrefs: {
          ...prev.checkInPrefs,
          lastNotificationAtMs: nowMs,
          notifiedKeys: [...existing.slice(-24), reminderKey],
        },
      };
    });
  }, []);

  const updateVoicePrefs = useCallback((patch: Partial<VoicePreferences>) => {
    setState((prev) => ({
      ...prev,
      voicePrefs: { ...prev.voicePrefs, ...patch },
    }));
  }, []);

  const updateSessionPrefs = useCallback((patch: Partial<SessionPreferences>) => {
    setState((prev) => ({
      ...prev,
      sessionPrefs: { ...prev.sessionPrefs, ...patch },
    }));
  }, []);

  const toggleWeakSubject = useCallback((subject: Subject) => {
    setState((prev) => {
      const exists = prev.profile.weakSubjects.includes(subject);
      const next = exists
        ? prev.profile.weakSubjects.filter((s) => s !== subject)
        : [...prev.profile.weakSubjects, subject];
      return {
        ...prev,
        profile: { ...prev.profile, weakSubjects: next },
      };
    });
  }, []);

  // --- Phase 4: Study Session & Break Lifecycle Actions ---

  const startNewStudySession = useCallback(
    (input: CreateSessionInput): { ok: boolean; error?: string; session?: StudySession } => {
      const nowMs = Date.now();
      if (!canAcceptSessionStartTap(lastSessionStartTapRef.current, nowMs)) {
        return { ok: false, error: 'Starting your session…' };
      }

      const current = stateRef.current;
      if (hasActiveStudySession(current.activeSession)) {
        return {
          ok: false,
          error: 'You already have an active study session. Resume or end it first.',
        };
      }

      const created = createReadyStudySession(input, nowMs, current.activeSession);
      if (!created.ok) {
        return { ok: false, error: created.error };
      }

      const started = startStudySession(created.session, nowMs);
      if (!started.ok) {
        return { ok: false, error: started.error };
      }

      lastSessionStartTapRef.current = nowMs;
      const newSession = started.session;
      const plannedMin = Math.max(1, Math.round(newSession.plannedDurationSec / 60));
      const event: SessionEventSummary = {
        type: 'started',
        timestampMs: nowMs,
        summary: `Started a ${plannedMin}-min study session on ${newSession.topic}.`,
        taskTitle: newSession.taskTitle,
        subject: newSession.subject,
      };

      setState((prev) => {
        if (hasActiveStudySession(prev.activeSession)) return prev;
        // Mark linked task as in_progress only if currently pending (never undo completed)
        const nextTasks = newSession.taskId
          ? prev.tasks.map((t) =>
              t.id === newSession.taskId && t.status === 'pending'
                ? { ...t, status: 'in_progress' as TaskStatus }
                : t,
            )
          : prev.tasks;

        return {
          ...prev,
          tasks: nextTasks,
          activeSession: newSession,
          activeBreak: null,
          lastSessionEvent: event,
        };
      });

      setRestoredSessionNotice(false);
      return { ok: true, session: newSession };
    },
    [],
  );

  const pauseActiveSession = useCallback(() => {
    const nowMs = Date.now();
    setState((prev) => {
      if (!prev.activeSession || prev.activeSession.state !== 'RUNNING') return prev;
      const res = pauseStudySession(prev.activeSession, nowMs);
      if (!res.ok) return prev;
      const event: SessionEventSummary = {
        type: 'paused',
        timestampMs: nowMs,
        summary: `Paused study session on ${res.session.topic}.`,
        taskTitle: res.session.taskTitle,
        subject: res.session.subject,
      };
      return {
        ...prev,
        activeSession: res.session,
        lastSessionEvent: event,
      };
    });
  }, []);

  const resumeActiveSession = useCallback(() => {
    const nowMs = Date.now();
    setRestoredSessionNotice(false);
    setState((prev) => {
      if (!prev.activeSession || prev.activeSession.state !== 'PAUSED') return prev;
      const res = resumeStudySession(prev.activeSession, nowMs);
      if (!res.ok) return prev;
      return {
        ...prev,
        activeSession: res.session,
      };
    });
  }, []);

  const endActiveSessionEarly = useCallback(() => {
    const nowMs = Date.now();
    setRestoredSessionNotice(false);
    setState((prev) => {
      if (!prev.activeSession) return prev;
      if (prev.activeSession.state !== 'RUNNING' && prev.activeSession.state !== 'PAUSED') {
        return prev;
      }
      const res = endSessionEarly(prev.activeSession, nowMs);
      if (!res.ok) return prev;
      const actualMin = Math.round(res.session.accumulatedStudySec / 60);
      const event: SessionEventSummary = {
        type: res.session.endedEarly ? 'ended_early' : 'completed',
        timestampMs: nowMs,
        summary: res.session.endedEarly
          ? `Ended study session on ${res.session.topic} early after ${actualMin} min.`
          : `Completed study session on ${res.session.topic} (${actualMin} min).`,
        taskTitle: res.session.taskTitle,
        subject: res.session.subject,
        actualStudyMin: actualMin,
      };
      return {
        ...prev,
        activeSession: res.session,
        lastSessionEvent: event,
      };
    });
  }, []);

  const cancelActiveSession = useCallback(() => {
    const nowMs = Date.now();
    lastSessionStartTapRef.current = 0;
    setRestoredSessionNotice(false);
    setState((prev) => {
      if (!prev.activeSession) return prev;
      const res = cancelStudySession(prev.activeSession, nowMs);
      if (!res.ok) return prev;

      // If linked task was moved to in_progress solely by this session and has 0 completedMin, revert to pending
      const nextTasks = prev.activeSession.taskId
        ? prev.tasks.map((t) =>
            t.id === prev.activeSession?.taskId &&
            t.status === 'in_progress' &&
            !(t.completedMin && t.completedMin > 0)
              ? { ...t, status: 'pending' as TaskStatus }
              : t,
          )
        : prev.tasks;

      return {
        ...prev,
        tasks: nextTasks,
        activeSession: null,
      };
    });
  }, []);

  const reconcileActiveTimers = useCallback(
    (nowMs: number = Date.now()): {
      sessionJustCompleted: StudySession | null;
      breakJustCompleted: BreakSession | null;
    } => {
      let sessionJustCompleted: StudySession | null = null;
      let breakJustCompleted: BreakSession | null = null;

      setState((prev) => {
        let nextSession = prev.activeSession;
        let nextBreak = prev.activeBreak;
        let nextEvent = prev.lastSessionEvent;
        let changed = false;

        if (nextSession && nextSession.state === 'RUNNING') {
          const rec = reconcileSessionWithNow(nextSession, nowMs);
          if (rec.justCompleted) {
            nextSession = rec.session;
            sessionJustCompleted = rec.session;
            const actualMin = Math.max(1, Math.round(rec.session.accumulatedStudySec / 60));
            nextEvent = {
              type: 'completed',
              timestampMs: nowMs,
              summary: `Completed planned ${actualMin}-min study session on ${rec.session.topic}.`,
              taskTitle: rec.session.taskTitle,
              subject: rec.session.subject,
              actualStudyMin: actualMin,
            };
            changed = true;
          }
        }

        if (nextBreak && nextBreak.state === 'RUNNING') {
          const recBrk = reconcileBreakWithNow(nextBreak, nowMs);
          if (recBrk.justCompleted) {
            nextBreak = recBrk.breakSession;
            breakJustCompleted = recBrk.breakSession;
            nextEvent = {
              type: 'break_ended',
              timestampMs: nowMs,
              summary: 'Finished post-session break and ready to decide next step.',
            };
            changed = true;
          }
        }

        if (!changed) return prev;
        return {
          ...prev,
          activeSession: nextSession,
          activeBreak: nextBreak,
          lastSessionEvent: nextEvent,
        };
      });

      return { sessionJustCompleted, breakJustCompleted };
    },
    [],
  );

  const submitSessionReflection = useCallback(
    (options: {
      outcome: StudySessionOutcome;
      reflection?: string;
      confirmTaskCompleted?: boolean;
    }): { ok: boolean; error?: string } => {
      const nowMs = Date.now();
      const current = stateRef.current;

      if (!current.activeSession || current.activeSession.state !== 'COMPLETED') {
        return { ok: false, error: 'No completed study session to record.' };
      }

      const linkedTask = current.activeSession.taskId
        ? current.tasks.find((t) => t.id === current.activeSession?.taskId) ?? null
        : null;

      const precheck = finalizeCompletedSessionOutcome(
        current.activeSession,
        current.sessionHistory,
        {
          outcome: options.outcome,
          reflection: options.reflection,
          confirmTaskCompleted: options.confirmTaskCompleted,
          nowMs,
          linkedTask,
        },
      );

      if (!precheck.ok) {
        return { ok: false, error: precheck.error };
      }

      lastSessionStartTapRef.current = 0;
      setState((prev) => {
        if (!prev.activeSession || prev.activeSession.state !== 'COMPLETED') {
          return prev;
        }

        const latestLinkedTask = prev.activeSession.taskId
          ? prev.tasks.find((t) => t.id === prev.activeSession?.taskId) ?? null
          : null;

        const finalized = finalizeCompletedSessionOutcome(
          prev.activeSession,
          prev.sessionHistory,
          {
            outcome: options.outcome,
            reflection: options.reflection,
            confirmTaskCompleted: options.confirmTaskCompleted,
            nowMs,
            linkedTask: latestLinkedTask,
          },
        );

        if (!finalized.ok) return prev;

        const { record, history, taskPatch } = finalized.result;

        const nextTasks =
          taskPatch && prev.activeSession.taskId
            ? prev.tasks.map((t) =>
                t.id === prev.activeSession?.taskId ? { ...t, ...taskPatch } : t,
              )
            : prev.tasks;

        const actualMin = Math.round(record.actualStudySec / 60);
        const eventType =
          options.outcome === 'struggling'
            ? 'struggled'
            : options.outcome === 'interrupted'
              ? 'interrupted'
              : record.status === 'ended_early'
                ? 'ended_early'
                : 'completed';

        const event: SessionEventSummary = {
          type: eventType,
          timestampMs: nowMs,
          summary:
            options.outcome === 'finished'
              ? `Finished ${actualMin}-min study session on ${record.topic}.`
              : options.outcome === 'partial'
                ? `Made partial progress (${actualMin} min) on ${record.topic}${record.reflection ? `: ${record.reflection}` : ''}.`
                : options.outcome === 'struggling'
                  ? `Struggled during ${actualMin}-min session on ${record.topic}${record.reflection ? `: ${record.reflection}` : ''}.`
                  : `Session on ${record.topic} was interrupted after ${actualMin} min.`,
          taskTitle: record.taskTitle,
          subject: record.subject,
          actualStudyMin: actualMin,
        };

        return {
          ...prev,
          tasks: nextTasks,
          sessionHistory: history,
          activeSession: null,
          lastSessionEvent: event,
        };
      });

      setRestoredSessionNotice(false);
      return { ok: true };
    },
    [],
  );

  const startBreak = useCallback((durationSec: number) => {
    const nowMs = Date.now();
    setState((prev) => {
      const created = createBreakSession(durationSec, nowMs);
      if (!created.ok) return prev;
      const started = startBreakSession(created.breakSession, nowMs);
      if (!started.ok) return prev;
      return {
        ...prev,
        activeBreak: started.breakSession,
      };
    });
  }, []);

  const pauseBreak = useCallback(() => {
    const nowMs = Date.now();
    setState((prev) => {
      if (!prev.activeBreak || prev.activeBreak.state !== 'RUNNING') return prev;
      const res = pauseBreakSession(prev.activeBreak, nowMs);
      if (!res.ok) return prev;
      return { ...prev, activeBreak: res.breakSession };
    });
  }, []);

  const resumeBreak = useCallback(() => {
    const nowMs = Date.now();
    setState((prev) => {
      if (!prev.activeBreak || prev.activeBreak.state !== 'PAUSED') return prev;
      const res = resumeBreakSession(prev.activeBreak, nowMs);
      if (!res.ok) return prev;
      return { ...prev, activeBreak: res.breakSession };
    });
  }, []);

  const finishBreakEarly = useCallback(() => {
    const nowMs = Date.now();
    setState((prev) => {
      if (!prev.activeBreak) return prev;
      const res = completeBreakEarly(prev.activeBreak, nowMs);
      if (!res.ok) return prev;
      return {
        ...prev,
        activeBreak: res.breakSession,
        lastSessionEvent: {
          type: 'break_ended',
          timestampMs: nowMs,
          summary: 'Ended break early and ready to continue when ready.',
        },
      };
    });
  }, []);

  const dismissBreak = useCallback(() => {
    setState((prev) => ({
      ...prev,
      activeBreak: null,
    }));
  }, []);

  const dismissRestoredSessionNotice = useCallback(() => {
    setRestoredSessionNotice(false);
  }, []);

  return {
    state,
    restoredSessionNotice,
    dismissRestoredSessionNotice,
    setLanguage,
    updateProfile,
    completeOnboarding,
    loadGuidedDemo,
    resetToOnboarding,
    addTask,
    updateTask,
    updateTaskStatus,
    deleteTask,
    acceptCommitment,
    applyBacklogRecovery,
    appendMessages,
    cycleTopicStatus,
    setTopicStatus,
    toggleTopicWeak,
    addMockTest,
    updateCheckInPrefs,
    updateCheckInSlot,
    dismissCheckIn,
    snoozeReminders,
    clearReminderSnooze,
    markReminderNotified,
    updateVoicePrefs,
    updateSessionPrefs,
    toggleWeakSubject,
    startNewStudySession,
    pauseActiveSession,
    resumeActiveSession,
    endActiveSessionEarly,
    cancelActiveSession,
    reconcileActiveTimers,
    submitSessionReflection,
    startBreak,
    pauseBreak,
    resumeBreak,
    finishBreakEarly,
    dismissBreak,
  };
}

