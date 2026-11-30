import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ENCOURAGEMENT_DURATION_MS,
  resolveFoldState,
  type FoldEncouragementEvent,
  type FoldState,
} from '../../domain/foldStates';
import type { VoiceInteractionState } from '../../domain/voiceStateMachine';
import type { AppTab, BreakSession, StudySession } from '../../types/pace';

interface FoldContextValue {
  /** Resolved live behavioral state of The Fold */
  foldState: FoldState;
  /** Most recent encouragement event (used only for subtle contextual reaction) */
  lastEncouragementEvent: FoldEncouragementEvent | null;
  /** Report live Mentor voice state to FoldController without coupling MentorView internals */
  reportVoiceActivity: (status: VoiceInteractionState, isSpeechPaused?: boolean) => void;
  /** Trigger a brief warm encouraging reaction on validated positive milestones */
  triggerEncouragement: (
    event: FoldEncouragementEvent,
    durationMs?: number,
  ) => void;
  /** Immediately clear any transient encouraging state (e.g., when focus starts) */
  clearEncouragement: () => void;
}

const DEFAULT_CONTEXT: FoldContextValue = {
  foldState: 'idle',
  lastEncouragementEvent: null,
  reportVoiceActivity: () => {},
  triggerEncouragement: () => {},
  clearEncouragement: () => {},
};

const FoldContext = createContext<FoldContextValue>(DEFAULT_CONTEXT);

interface FoldControllerProps {
  activeTab: AppTab;
  activeSession: StudySession | null;
  activeBreak: BreakSession | null;
  children: React.ReactNode;
}

/**
 * Connects real PACE application events (voice lifecycle, study sessions, breaks,
 * validated task/commitment completions, tab visibility) to The Fold's behavioral state.
 *
 * State updates stay scoped inside FoldContext consumers so unrelated views do not re-render.
 */
export const FoldController: React.FC<FoldControllerProps> = ({
  activeTab,
  activeSession,
  activeBreak,
  children,
}) => {
  const [voiceActivity, setVoiceActivity] = useState<{
    status: VoiceInteractionState;
    isSpeechPaused: boolean;
  }>({ status: 'idle', isSpeechPaused: false });

  const [encouragementState, setEncouragementState] = useState<{
    untilMs: number | null;
    event: FoldEncouragementEvent | null;
  }>({ untilMs: null, event: null });

  const [appVisible, setAppVisible] = useState<boolean>(() =>
    typeof document === 'undefined' ? true : document.visibilityState === 'visible',
  );

  const encouragementTimerRef = useRef<number | null>(null);

  // Track tab visibility so Fold returns to IDLE when the app is inactive
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVisibilityChange = () => {
      setAppVisible(document.visibilityState === 'visible');
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  // Reset voice activity whenever the student leaves the Mentor screen
  useEffect(() => {
    if (activeTab !== 'mentor') {
      setVoiceActivity((prev) =>
        prev.status === 'idle' && !prev.isSpeechPaused
          ? prev
          : { status: 'idle', isSpeechPaused: false },
      );
    }
  }, [activeTab]);

  // Clear transient encouragement immediately if an active study session or break begins
  useEffect(() => {
    if (activeSession?.state === 'RUNNING' || activeBreak?.state === 'RUNNING') {
      if (encouragementTimerRef.current !== null) {
        window.clearTimeout(encouragementTimerRef.current);
        encouragementTimerRef.current = null;
      }
      setEncouragementState((prev) =>
        prev.untilMs === null ? prev : { untilMs: null, event: null },
      );
    }
  }, [activeSession?.state, activeBreak?.state]);

  // Cleanup timer on unmount
  useEffect(() => {
    return () => {
      if (encouragementTimerRef.current !== null) {
        window.clearTimeout(encouragementTimerRef.current);
      }
    };
  }, []);

  const reportVoiceActivity = useCallback(
    (status: VoiceInteractionState, isSpeechPaused = false) => {
      setVoiceActivity((prev) =>
        prev.status === status && prev.isSpeechPaused === isSpeechPaused
          ? prev
          : { status, isSpeechPaused },
      );
    },
    [],
  );

  const clearEncouragement = useCallback(() => {
    if (encouragementTimerRef.current !== null) {
      window.clearTimeout(encouragementTimerRef.current);
      encouragementTimerRef.current = null;
    }
    setEncouragementState((prev) =>
      prev.untilMs === null ? prev : { untilMs: null, event: null },
    );
  }, []);

  const triggerEncouragement = useCallback(
    (
      event: FoldEncouragementEvent,
      durationMs: number = ENCOURAGEMENT_DURATION_MS,
    ) => {
      if (encouragementTimerRef.current !== null) {
        window.clearTimeout(encouragementTimerRef.current);
      }
      const untilMs = Date.now() + durationMs;
      setEncouragementState({ untilMs, event });
      encouragementTimerRef.current = window.setTimeout(() => {
        encouragementTimerRef.current = null;
        setEncouragementState({ untilMs: null, event: null });
      }, durationMs);
    },
    [],
  );

  const foldState = useMemo(() => {
    return resolveFoldState({
      activeTab,
      activeSession,
      activeBreak,
      voiceStatus: voiceActivity.status,
      isSpeechPaused: voiceActivity.isSpeechPaused,
      encouragementActiveUntilMs: encouragementState.untilMs,
      nowMs: Date.now(),
      appVisible,
    });
  }, [
    activeTab,
    activeSession,
    activeBreak,
    voiceActivity.status,
    voiceActivity.isSpeechPaused,
    encouragementState.untilMs,
    appVisible,
  ]);

  const value = useMemo<FoldContextValue>(
    () => ({
      foldState,
      lastEncouragementEvent: encouragementState.event,
      reportVoiceActivity,
      triggerEncouragement,
      clearEncouragement,
    }),
    [
      foldState,
      encouragementState.event,
      reportVoiceActivity,
      triggerEncouragement,
      clearEncouragement,
    ],
  );

  return <FoldContext.Provider value={value}>{children}</FoldContext.Provider>;
};

export function useFold(): FoldContextValue {
  return useContext(FoldContext);
}
