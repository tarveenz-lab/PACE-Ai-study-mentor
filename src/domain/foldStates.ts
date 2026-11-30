import type { AppTab, BreakSession, StudySession, TaskStatus } from '../types/pace';
import type { VoiceInteractionState } from './voiceStateMachine';

/**
 * Locked Phase 5 behavioral state set for The Fold.
 * Strictly separated from rendering and PACE business logic.
 */
export type FoldState =
  | 'idle'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'encouraging'
  | 'resting';

export type FoldSize = 'xs' | 'sm' | 'md' | 'lg';

export type FoldEncouragementEvent =
  | 'task_completed'
  | 'commitment_confirmed'
  | 'resumed_after_interruption';

/** Locked Fold A / Classic color palette from brand board */
export const FOLD_PALETTE = {
  cream: '#F8E5D2',
  saffron: '#FFC94D',
  powderBlue: '#BFD3EE',
  lavender: '#CDB8EA',
  blush: '#E8B9A0',
  eyes: '#49353B',
} as const;

export const ENCOURAGEMENT_DURATION_MS = 2600;

export interface FoldStateMeta {
  label: string;
  ariaStatus: string;
  allowsMotion: boolean;
}

export const FOLD_STATE_META: Record<FoldState, FoldStateMeta> = {
  idle: {
    label: 'Idle',
    ariaStatus: 'The Fold is resting calmly and ready',
    allowsMotion: true,
  },
  listening: {
    label: 'Listening',
    ariaStatus: 'The Fold is listening attentively',
    allowsMotion: true,
  },
  thinking: {
    label: 'Thinking',
    ariaStatus: 'The Fold is thinking through your plan',
    allowsMotion: true,
  },
  speaking: {
    label: 'Speaking',
    ariaStatus: 'The Fold is speaking with you',
    allowsMotion: true,
  },
  encouraging: {
    label: 'Encouraging',
    ariaStatus: 'The Fold is warmly encouraging your progress',
    allowsMotion: true,
  },
  resting: {
    label: 'Resting',
    ariaStatus: 'The Fold is quietly resting to protect your focus',
    allowsMotion: false,
  },
};

export interface FoldStateInputs {
  activeTab: AppTab;
  activeSession: Pick<StudySession, 'state'> | null;
  activeBreak?: Pick<BreakSession, 'state'> | null;
  voiceStatus?: VoiceInteractionState;
  isSpeechPaused?: boolean;
  encouragementActiveUntilMs?: number | null;
  nowMs?: number;
  appVisible?: boolean;
}

/**
 * Deterministic priority resolver mapping real PACE application state to The Fold's state.
 *
 * Conflict priority:
 * 1. Active running study session ALWAYS locks Fold to RESTING (protects concentration).
 * 2. Active running break ALWAYS locks Fold to RESTING (calm, non-distracting recovery).
 * 3. Inactive/backgrounded app tab returns Fold to IDLE (unless a study session or break is running).
 * 4. Active Mentor voice lifecycle (listening -> thinking -> speaking -> idle) when on Mentor tab.
 * 5. Valid transient encouraging moments (task completion, commitment confirmation, resuming after interruption).
 * 6. Default (paused session/break, mentor exited, idle) -> IDLE.
 */
export function resolveFoldState(inputs: FoldStateInputs): FoldState {
  const {
    activeTab,
    activeSession,
    activeBreak = null,
    voiceStatus = 'idle',
    isSpeechPaused = false,
    encouragementActiveUntilMs = null,
    nowMs = Date.now(),
    appVisible = true,
  } = inputs;

  // Priority 1: Active study session ALWAYS wins to protect focus.
  if (activeSession?.state === 'RUNNING') {
    return 'resting';
  }

  // Priority 2: Active running break ALWAYS locks Fold to RESTING.
  if (activeBreak?.state === 'RUNNING') {
    return 'resting';
  }

  // Priority 3: Hidden/inactive browser tab rests cleanly in IDLE.
  if (!appVisible) {
    return 'idle';
  }

  // Priority 4: Active voice interaction while on Mentor view.
  if (activeTab === 'mentor') {
    if (voiceStatus === 'listening') return 'listening';
    if (voiceStatus === 'processing') return 'thinking';
    if (voiceStatus === 'speaking') {
      return isSpeechPaused ? 'idle' : 'speaking';
    }
  }

  // Priority 5: Brief encouraging reaction during validated positive moments.
  if (
    typeof encouragementActiveUntilMs === 'number' &&
    nowMs < encouragementActiveUntilMs
  ) {
    return 'encouraging';
  }

  // Priority 6: Paused session/break, mentor exited, or resting default -> IDLE.
  return 'idle';
}

/**
 * Guards task-completion encouragement so only genuine transitions into `completed` trigger it
 * (never unchecking a task, marking partial/pending, or re-tapping an already-completed task).
 */
export function isValidTaskCompletionForFold(
  previousStatus: TaskStatus | undefined,
  nextStatus: TaskStatus,
): boolean {
  return nextStatus === 'completed' && previousStatus !== 'completed';
}

/**
 * Guards commitment confirmation encouragement so only newly confirmed commitments react.
 */
export function isValidCommitmentConfirmationForFold(
  alreadyAccepted: boolean | undefined,
): boolean {
  return !alreadyAccepted;
}

/**
 * Computes whether motion should actually run for a Fold instance given its state and user settings.
 */
export function shouldFoldAnimate(options: {
  state: FoldState;
  animated?: boolean;
  staticMode?: boolean;
  prefersReducedMotion?: boolean;
}): boolean {
  const {
    state,
    animated = true,
    staticMode = false,
    prefersReducedMotion = false,
  } = options;

  if (staticMode || !animated || prefersReducedMotion) {
    return false;
  }

  return FOLD_STATE_META[state].allowsMotion;
}
