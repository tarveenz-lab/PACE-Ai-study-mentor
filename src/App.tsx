import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActiveSessionBanner } from './components/ActiveSessionBanner';
import { FoldController } from './components/fold/FoldController';
import { HomeView } from './components/HomeView';
import { MentorView } from './components/MentorView';
import { MobileBottomNav, TopNavigation } from './components/Navigation';
import { OnboardingFlow } from './components/OnboardingFlow';
import { ProgressView } from './components/ProgressView';
import { ReplanModal } from './components/ReplanModal';
import { SessionStartModal } from './components/SessionStartModal';
import { SettingsView } from './components/SettingsView';
import { StudyPlanView } from './components/StudyPlanView';
import { StudySessionOverlay } from './components/StudySessionOverlay';
import { SyllabusView } from './components/SyllabusView';
import {
  formatLocalDate,
  selectNextActionableTask,
} from './domain/paceEngine';
import {
  formatRecordedDuration,
  prefillSessionFromTask,
} from './domain/studySession';
import { usePaceState } from './hooks/usePaceState';
import { deliverBrowserNotificationIfAllowed } from './services/notificationService';
import type {
  AppTab,
  CheckInKind,
  SessionStartDraft,
  StudySession,
} from './types/pace';

function readTestDurationOverrideSec(): number | null {
  if (typeof window === 'undefined') return null;
  const raw = new URLSearchParams(window.location.search).get('testSessionSec');
  if (!raw) return null;
  const parsed = Number(raw);
  if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 300) {
    return Math.round(parsed);
  }
  return null;
}

export default function App() {
  const {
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
  } = usePaceState();

  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [replanOpen, setReplanOpen] = useState(false);
  const [mentorInitialPrompt, setMentorInitialPrompt] = useState<string | null>(null);
  const [mentorInitialCheckIn, setMentorInitialCheckIn] = useState<{
    kind: CheckInKind;
    prompt: string;
  } | null>(null);

  // Phase 4 UI state
  const [sessionSetupDraft, setSessionSetupDraft] = useState<SessionStartDraft | null>(null);
  const [overlayOpen, setOverlayOpen] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const notifiedCompletionIdsRef = useRef<Set<string>>(new Set());

  const testDurationOverrideSec = useMemo(() => readTestDurationOverrideSec(), []);

  const linkedTask = useMemo(() => {
    if (!state.activeSession?.taskId) return null;
    return state.tasks.find((t) => t.id === state.activeSession?.taskId) ?? null;
  }, [state.activeSession?.taskId, state.tasks]);

  const handleTimerReconciliation = useCallback(() => {
    const currentNow = Date.now();
    setNowMs(currentNow);
    reconcileActiveTimers(currentNow);
  }, [reconcileActiveTimers]);

  // Open reflection & deliver single calm notification when a study session reaches COMPLETED
  useEffect(() => {
    const sess = state.activeSession;
    if (!sess || sess.state !== 'COMPLETED') return;
    if (notifiedCompletionIdsRef.current.has(sess.id)) return;
    notifiedCompletionIdsRef.current.add(sess.id);

    // If restored on reload as already completed, let the reload recovery banner guide the user;
    // otherwise open the reflection view immediately when the timer finishes.
    if (!restoredSessionNotice) {
      setOverlayOpen(true);
    }

    const currentNow = Date.now();
    const nowDate = new Date(currentNow);
    const nowMinutes = nowDate.getHours() * 60 + nowDate.getMinutes();
    const key = `session_done:${sess.id}`;
    const res = deliverBrowserNotificationIfAllowed({
      prefs: state.checkInPrefs,
      nowMs: currentNow,
      nowMinutes,
      reminderKey: key,
      title: 'Study session complete',
      body: `Recorded ${formatRecordedDuration(sess.accumulatedStudySec)} on ${sess.topic}. Open PACE to reflect or take a short break.`,
      ignoreCooldown: true,
    });
    if (res.delivered) {
      markReminderNotified(key, currentNow);
    }
  }, [state.activeSession, state.checkInPrefs, restoredSessionNotice, markReminderNotified]);

  // Open break completion card & deliver single calm notification when break reaches COMPLETED
  useEffect(() => {
    const brk = state.activeBreak;
    if (!brk || brk.state !== 'COMPLETED') return;
    if (notifiedCompletionIdsRef.current.has(brk.id)) return;
    notifiedCompletionIdsRef.current.add(brk.id);

    setOverlayOpen(true);

    const currentNow = Date.now();
    const nowDate = new Date(currentNow);
    const nowMinutes = nowDate.getHours() * 60 + nowDate.getMinutes();
    const key = `break_done:${brk.id}`;
    const res = deliverBrowserNotificationIfAllowed({
      prefs: state.checkInPrefs,
      nowMs: currentNow,
      nowMinutes,
      reminderKey: key,
      title: 'Break complete',
      body: 'Your break is finished. Continue studying whenever you are ready.',
      ignoreCooldown: true,
    });
    if (res.delivered) {
      markReminderNotified(key, currentNow);
    }
  }, [state.activeBreak, state.checkInPrefs, markReminderNotified]);

  // Run lightweight 500ms/1s wall-clock sync only while a session or break is actively running
  const hasRunningTimer =
    state.activeSession?.state === 'RUNNING' ||
    state.activeBreak?.state === 'RUNNING';

  useEffect(() => {
    if (!hasRunningTimer) return;
    handleTimerReconciliation();
    const intervalId = window.setInterval(handleTimerReconciliation, 500);
    return () => window.clearInterval(intervalId);
  }, [hasRunningTimer, handleTimerReconciliation]);

  // Reconcile immediately on visibilitychange / window focus so background throttling never causes drift
  useEffect(() => {
    const onVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        handleTimerReconciliation();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityOrFocus);
    window.addEventListener('focus', onVisibilityOrFocus);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
      window.removeEventListener('focus', onVisibilityOrFocus);
    };
  }, [handleTimerReconciliation]);

  const openMentorWithIntent = (
    prefillPrompt?: string,
    checkIn?: { kind: CheckInKind; prompt: string },
  ) => {
    if (prefillPrompt) setMentorInitialPrompt(prefillPrompt);
    if (checkIn) setMentorInitialCheckIn(checkIn);
    setActiveTab('mentor');
  };

  const openSessionSetup = (draft: SessionStartDraft) => {
    setSessionSetupDraft({
      ...draft,
      ...(testDurationOverrideSec ? { plannedDurationSec: testDurationOverrideSec } : {}),
    });
  };

  const openNextSessionPicker = () => {
    const todayStr = formatLocalDate(new Date());
    const nextTask = selectNextActionableTask(state.tasks, todayStr);
    if (nextTask) {
      openSessionSetup(prefillSessionFromTask(nextTask, 'home'));
    } else {
      openSessionSetup({
        origin: 'manual',
        durationMin: state.sessionPrefs.defaultDurationMin,
      });
    }
  };

  const handleStartSmallerFollowUp = (snapshot: StudySession, durationMin: number) => {
    setOverlayOpen(false);
    openSessionSetup({
      origin: snapshot.origin,
      taskId: snapshot.taskId,
      taskTitle: snapshot.taskTitle,
      subject: snapshot.subject,
      topic: snapshot.topic,
      goal: snapshot.goal,
      priority: snapshot.priority,
      durationMin,
    });
  };

  if (!state.profile.onboarded) {
    return (
      <OnboardingFlow
        language={state.profile.language}
        voicePrefs={state.voicePrefs}
        onChangeLanguage={setLanguage}
        onToggleAutoSpeak={(enabled) => updateVoicePrefs({ autoSpeak: enabled })}
        onCompleteOnboarding={(profile, starterTasks, summary, firstCommitment, checkInStyle) => {
          completeOnboarding(profile, starterTasks, summary, firstCommitment, checkInStyle);
          setActiveTab('home');
        }}
        onLoadGuidedDemo={() => {
          loadGuidedDemo();
          setActiveTab('home');
        }}
      />
    );
  }

  return (
    <FoldController
      activeTab={activeTab}
      activeSession={state.activeSession}
      activeBreak={state.activeBreak}
    >
      <div
        className={`bg-[#F8F7F4] text-[#1A1D26] ${
          activeTab === 'mentor'
            ? 'flex h-[100dvh] flex-col overflow-hidden md:block md:h-auto md:min-h-screen md:overflow-visible'
            : 'min-h-screen'
        }`}
      >
        <TopNavigation activeTab={activeTab} onSelectTab={setActiveTab} />

      <ActiveSessionBanner
        nowMs={nowMs}
        activeSession={state.activeSession}
        activeBreak={state.activeBreak}
        restoredSessionNotice={restoredSessionNotice}
        overlayOpen={overlayOpen}
        onOpenOverlay={() => {
          setNowMs(Date.now());
          setOverlayOpen(true);
        }}
        onPauseSession={pauseActiveSession}
        onResumeSession={resumeActiveSession}
        onPauseBreak={pauseBreak}
        onResumeBreak={resumeBreak}
        onDismissRestoredNotice={dismissRestoredSessionNotice}
      />

      <main
        className={
          activeTab === 'mentor'
            ? 'flex min-h-0 flex-1 flex-col md:block'
            : undefined
        }
      >
        {activeTab === 'home' && (
          <HomeView
            state={state}
            onTalkToPace={openMentorWithIntent}
            onOpenReplan={() => setReplanOpen(true)}
            onOpenPlan={() => setActiveTab('plan')}
            onUpdateTaskStatus={updateTaskStatus}
            onDismissCheckIn={dismissCheckIn}
            onSnoozeReminders={snoozeReminders}
            onStartStudySession={openSessionSetup}
            onOpenActiveSession={() => {
              setNowMs(Date.now());
              setOverlayOpen(true);
            }}
          />
        )}

        {activeTab === 'mentor' && (
          <MentorView
            state={state}
            initialPrompt={mentorInitialPrompt}
            initialCheckIn={mentorInitialCheckIn}
            onClearInitialIntent={() => {
              setMentorInitialPrompt(null);
              setMentorInitialCheckIn(null);
            }}
            onChangeLanguage={setLanguage}
            onToggleAutoSpeak={(enabled) => updateVoicePrefs({ autoSpeak: enabled })}
            onAppendMessages={appendMessages}
            onAcceptCommitment={acceptCommitment}
            onOpenReplan={() => setReplanOpen(true)}
            onStartStudySession={openSessionSetup}
          />
        )}

        {activeTab === 'plan' && (
          <StudyPlanView
            state={state}
            onAddTask={addTask}
            onUpdateTask={updateTask}
            onUpdateTaskStatus={updateTaskStatus}
            onDeleteTask={deleteTask}
            onOpenReplan={() => setReplanOpen(true)}
            onStartStudySession={openSessionSetup}
          />
        )}

        {activeTab === 'syllabus' && (
          <SyllabusView
            state={state}
            onSetTopicStatus={setTopicStatus}
            onToggleTopicWeak={toggleTopicWeak}
            onAskPaceAboutTopic={(prompt) => openMentorWithIntent(prompt)}
          />
        )}

        {activeTab === 'progress' && (
          <ProgressView
            state={state}
            onAddMockTest={addMockTest}
            onAskPace={(prompt) => openMentorWithIntent(prompt)}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsView
            state={state}
            onChangeLanguage={setLanguage}
            onUpdateProfile={updateProfile}
            onToggleWeakSubject={toggleWeakSubject}
            onUpdateCheckInPrefs={updateCheckInPrefs}
            onUpdateCheckInSlot={updateCheckInSlot}
            onSnoozeReminders={snoozeReminders}
            onClearReminderSnooze={clearReminderSnooze}
            onUpdateVoicePrefs={updateVoicePrefs}
            onResetOnboarding={() => {
              resetToOnboarding();
              setOverlayOpen(false);
              setSessionSetupDraft(null);
              setActiveTab('home');
            }}
          />
        )}
      </main>

      <MobileBottomNav activeTab={activeTab} onSelectTab={setActiveTab} />

      <SessionStartModal
        open={sessionSetupDraft !== null}
        draft={sessionSetupDraft}
        activeSession={state.activeSession}
        defaultDurationMin={state.sessionPrefs.defaultDurationMin}
        onClose={() => setSessionSetupDraft(null)}
        onReturnToActive={() => {
          setNowMs(Date.now());
          setOverlayOpen(true);
        }}
        onConfirmStart={(input) => {
          const res = startNewStudySession(input);
          if (res.ok) {
            setSessionSetupDraft(null);
            setNowMs(Date.now());
            setOverlayOpen(true);
          }
          return res;
        }}
      />

      <StudySessionOverlay
        open={overlayOpen}
        nowMs={nowMs}
        activeSession={state.activeSession}
        activeBreak={state.activeBreak}
        linkedTask={linkedTask}
        testBreakDurationSec={testDurationOverrideSec}
        onMinimize={() => setOverlayOpen(false)}
        onPauseSession={pauseActiveSession}
        onResumeSession={resumeActiveSession}
        onEndSessionEarly={endActiveSessionEarly}
        onCancelSession={() => {
          cancelActiveSession();
          setOverlayOpen(false);
        }}
        onAskPaceDuringSession={(prompt) => {
          pauseActiveSession();
          setOverlayOpen(false);
          openMentorWithIntent(prompt);
        }}
        onSubmitReflection={submitSessionReflection}
        onStartBreak={(durationSec) => {
          startBreak(durationSec);
          setNowMs(Date.now());
          setOverlayOpen(true);
        }}
        onPauseBreak={pauseBreak}
        onResumeBreak={resumeBreak}
        onFinishBreakEarly={finishBreakEarly}
        onDismissBreak={dismissBreak}
        onStartSmallerFollowUp={handleStartSmallerFollowUp}
        onOpenReplan={() => setReplanOpen(true)}
        onOpenNextSessionPicker={openNextSessionPicker}
      />

      <ReplanModal
        open={replanOpen}
        state={state}
        onClose={() => setReplanOpen(false)}
        onApplyRecovery={(recovery) => {
          applyBacklogRecovery(recovery);
          setActiveTab('plan');
        }}
      />
      </div>
    </FoldController>
  );
}

