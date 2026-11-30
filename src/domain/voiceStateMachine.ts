export type VoiceInteractionState =
  | 'idle'
  | 'listening'
  | 'processing'
  | 'speaking'
  | 'error';

export type VoiceProcessingPhase =
  | 'transcribing'
  | 'thinking'
  | 'preparing_audio';

export type VoiceCaptureMode = 'auto' | 'webspeech' | 'recorder';

export type VoiceErrorKind =
  | 'permission_denied'
  | 'unsupported_browser'
  | 'no_speech'
  | 'transcription_failed'
  | 'network_error'
  | 'tts_failed'
  | 'chat_failed';

export interface VoiceErrorInfo {
  kind: VoiceErrorKind;
  title: string;
  message: string;
  canRetry: boolean;
  canSwitchToRecorder: boolean;
  canFocusText: boolean;
  canContinueTextOnly: boolean;
}

export interface VoiceMachineState {
  status: VoiceInteractionState;
  processingPhase: VoiceProcessingPhase | null;
  captureMode: VoiceCaptureMode;
  activeCaptureEngine: 'webspeech' | 'recorder' | null;
  liveTranscript: string;
  pendingReviewTranscript: string | null;
  pendingReviewReason: string | null;
  isSpeechPaused: boolean;
  activeSpeakingMessageId: string | null;
  error: VoiceErrorInfo | null;
  lastFailedMessage: string | null;
  lastMicTapAtMs: number;
}

export const MIC_TAP_DEBOUNCE_MS = 350;

export function createInitialVoiceState(
  captureMode: VoiceCaptureMode = 'auto',
): VoiceMachineState {
  return {
    status: 'idle',
    processingPhase: null,
    captureMode,
    activeCaptureEngine: null,
    liveTranscript: '',
    pendingReviewTranscript: null,
    pendingReviewReason: null,
    isSpeechPaused: false,
    activeSpeakingMessageId: null,
    error: null,
    lastFailedMessage: null,
    lastMicTapAtMs: 0,
  };
}

export function buildVoiceError(
  kind: VoiceErrorKind,
  detail?: string,
  options?: { hasRecorderFallback?: boolean },
): VoiceErrorInfo {
  const hasRecorder = Boolean(options?.hasRecorderFallback);

  switch (kind) {
    case 'permission_denied':
      return {
        kind,
        title: 'Microphone access blocked',
        message:
          detail ||
          'Allow microphone permission in your browser bar to talk, or continue by typing below.',
        canRetry: true,
        canSwitchToRecorder: false,
        canFocusText: true,
        canContinueTextOnly: false,
      };
    case 'unsupported_browser':
      return {
        kind,
        title: 'Voice input unavailable here',
        message:
          detail ||
          'This browser does not support voice capture. You can type naturally in Hinglish, Hindi, or English below.',
        canRetry: false,
        canSwitchToRecorder: false,
        canFocusText: true,
        canContinueTextOnly: false,
      };
    case 'no_speech':
      return {
        kind,
        title: 'Did not catch clear speech',
        message:
          detail ||
          'No clear voice was detected. Tap Try again and speak calmly, or type below.',
        canRetry: true,
        canSwitchToRecorder: hasRecorder,
        canFocusText: true,
        canContinueTextOnly: false,
      };
    case 'transcription_failed':
      return {
        kind,
        title: 'Could not understand that recording',
        message:
          detail ||
          'Speech recognition paused or could not transcribe clearly. Try again, switch capture mode, or type below.',
        canRetry: true,
        canSwitchToRecorder: hasRecorder,
        canFocusText: true,
        canContinueTextOnly: false,
      };
    case 'tts_failed':
      return {
        kind,
        title: 'Voice playback unavailable right now',
        message:
          detail ||
          'PACE replied in the conversation, but audio playback could not start. You can retry voice or continue reading.',
        canRetry: true,
        canSwitchToRecorder: false,
        canFocusText: false,
        canContinueTextOnly: true,
      };
    case 'network_error':
      return {
        kind,
        title: 'Connection interrupted',
        message:
          detail ||
          'Could not reach PACE right now. Your message and conversation history are safe — tap Retry when ready.',
        canRetry: true,
        canSwitchToRecorder: false,
        canFocusText: true,
        canContinueTextOnly: false,
      };
    case 'chat_failed':
    default:
      return {
        kind: 'chat_failed',
        title: 'Could not get a reply yet',
        message:
          detail ||
          'PACE had trouble responding just now. Your message is preserved — tap Retry or continue typing.',
        canRetry: true,
        canSwitchToRecorder: false,
        canFocusText: true,
        canContinueTextOnly: false,
      };
  }
}

export function canAcceptMicTap(
  state: VoiceMachineState,
  nowMs: number,
): boolean {
  if (state.status === 'processing') return false;
  if (nowMs - state.lastMicTapAtMs < MIC_TAP_DEBOUNCE_MS) return false;
  return true;
}

export function canStopListeningFromOrb(
  state: VoiceMachineState,
  nowMs: number,
): boolean {
  if (state.status !== 'listening') return false;
  return nowMs - state.lastMicTapAtMs >= MIC_TAP_DEBOUNCE_MS;
}

export type VoiceAction =
  | {
      type: 'START_LISTENING';
      nowMs: number;
      engine: 'webspeech' | 'recorder';
    }
  | { type: 'UPDATE_LIVE_TRANSCRIPT'; text: string }
  | { type: 'CANCEL_LISTENING' }
  | { type: 'BEGIN_TRANSCRIBING' }
  | { type: 'TRANSCRIPT_NEEDS_REVIEW'; transcript: string; reason?: string }
  | { type: 'UPDATE_REVIEW_TRANSCRIPT'; transcript: string }
  | { type: 'DISCARD_REVIEW_TRANSCRIPT' }
  | { type: 'BEGIN_THINKING' }
  | { type: 'BEGIN_PREPARING_AUDIO' }
  | { type: 'BEGIN_SPEAKING'; messageId?: string | null }
  | { type: 'PAUSE_SPEAKING' }
  | { type: 'RESUME_SPEAKING' }
  | { type: 'STOP_SPEAKING' }
  | { type: 'TYPING_STARTED' }
  | { type: 'SET_CAPTURE_MODE'; mode: VoiceCaptureMode }
  | { type: 'SET_ERROR'; error: VoiceErrorInfo; failedMessage?: string | null }
  | { type: 'CLEAR_ERROR' }
  | { type: 'RESET_TO_IDLE' };

export function reduceVoiceState(
  state: VoiceMachineState,
  action: VoiceAction,
): VoiceMachineState {
  switch (action.type) {
    case 'START_LISTENING': {
      // Prevent duplicate capture starts when already listening or processing
      if (state.status === 'listening' || state.status === 'processing') {
        return state;
      }
      if (action.nowMs - state.lastMicTapAtMs < MIC_TAP_DEBOUNCE_MS) {
        return state;
      }
      return {
        ...state,
        status: 'listening',
        processingPhase: null,
        activeCaptureEngine: action.engine,
        liveTranscript: '',
        pendingReviewTranscript: null,
        pendingReviewReason: null,
        isSpeechPaused: false,
        activeSpeakingMessageId: null,
        error: null,
        lastMicTapAtMs: action.nowMs,
      };
    }

    case 'UPDATE_LIVE_TRANSCRIPT': {
      if (state.status !== 'listening') return state;
      return {
        ...state,
        liveTranscript: action.text,
      };
    }

    case 'CANCEL_LISTENING': {
      return {
        ...state,
        status: 'idle',
        processingPhase: null,
        activeCaptureEngine: null,
        liveTranscript: '',
      };
    }

    case 'BEGIN_TRANSCRIBING': {
      return {
        ...state,
        status: 'processing',
        processingPhase: 'transcribing',
        activeCaptureEngine: null,
        error: null,
      };
    }

    case 'TRANSCRIPT_NEEDS_REVIEW': {
      return {
        ...state,
        status: 'idle',
        processingPhase: null,
        activeCaptureEngine: null,
        liveTranscript: '',
        pendingReviewTranscript: action.transcript,
        pendingReviewReason:
          action.reason ?? 'Speech confidence was low — check or edit before sending.',
        error: null,
      };
    }

    case 'UPDATE_REVIEW_TRANSCRIPT': {
      return {
        ...state,
        pendingReviewTranscript: action.transcript,
      };
    }

    case 'DISCARD_REVIEW_TRANSCRIPT': {
      return {
        ...state,
        pendingReviewTranscript: null,
        pendingReviewReason: null,
      };
    }

    case 'BEGIN_THINKING': {
      return {
        ...state,
        status: 'processing',
        processingPhase: 'thinking',
        activeCaptureEngine: null,
        liveTranscript: '',
        pendingReviewTranscript: null,
        pendingReviewReason: null,
        isSpeechPaused: false,
        activeSpeakingMessageId: null,
        error: null,
        lastFailedMessage: null,
      };
    }

    case 'BEGIN_PREPARING_AUDIO': {
      return {
        ...state,
        status: 'processing',
        processingPhase: 'preparing_audio',
        activeCaptureEngine: null,
        error: null,
      };
    }

    case 'BEGIN_SPEAKING': {
      return {
        ...state,
        status: 'speaking',
        processingPhase: null,
        activeCaptureEngine: null,
        isSpeechPaused: false,
        activeSpeakingMessageId: action.messageId ?? null,
        error: null,
      };
    }

    case 'PAUSE_SPEAKING': {
      if (state.status !== 'speaking') return state;
      return {
        ...state,
        isSpeechPaused: true,
      };
    }

    case 'RESUME_SPEAKING': {
      if (state.status !== 'speaking') return state;
      return {
        ...state,
        isSpeechPaused: false,
      };
    }

    case 'STOP_SPEAKING': {
      if (state.status !== 'speaking') {
        return {
          ...state,
          isSpeechPaused: false,
          activeSpeakingMessageId: null,
        };
      }
      return {
        ...state,
        status: 'idle',
        isSpeechPaused: false,
        activeSpeakingMessageId: null,
      };
    }

    case 'TYPING_STARTED': {
      if (
        state.status === 'listening' ||
        state.status === 'speaking' ||
        (state.status === 'processing' && state.processingPhase === 'preparing_audio')
      ) {
        return {
          ...state,
          status: 'idle',
          processingPhase: null,
          activeCaptureEngine: null,
          liveTranscript: '',
          isSpeechPaused: false,
          activeSpeakingMessageId: null,
        };
      }
      if (state.status === 'error' && state.error?.kind !== 'chat_failed') {
        return {
          ...state,
          status: 'idle',
          error: null,
        };
      }
      return state;
    }

    case 'SET_CAPTURE_MODE': {
      return {
        ...state,
        captureMode: action.mode,
      };
    }

    case 'SET_ERROR': {
      return {
        ...state,
        status: 'error',
        processingPhase: null,
        activeCaptureEngine: null,
        liveTranscript: '',
        isSpeechPaused: false,
        activeSpeakingMessageId: null,
        error: action.error,
        lastFailedMessage:
          action.failedMessage !== undefined
            ? action.failedMessage
            : state.lastFailedMessage,
      };
    }

    case 'CLEAR_ERROR': {
      return {
        ...state,
        status: state.status === 'error' ? 'idle' : state.status,
        error: null,
      };
    }

    case 'RESET_TO_IDLE': {
      return {
        ...state,
        status: 'idle',
        processingPhase: null,
        activeCaptureEngine: null,
        liveTranscript: '',
        isSpeechPaused: false,
        activeSpeakingMessageId: null,
      };
    }

    default:
      return state;
  }
}

export function evaluateTranscriptQuality(
  rawText: string,
  confidence?: number | null,
): {
  cleaned: string;
  isEmpty: boolean;
  isUncertain: boolean;
  reason?: string;
} {
  const cleaned = rawText.replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    return { cleaned: '', isEmpty: true, isUncertain: false };
  }

  if (typeof confidence === 'number' && confidence > 0 && confidence < 0.72) {
    return {
      cleaned,
      isEmpty: false,
      isUncertain: true,
      reason: 'Background noise or accent made a few words uncertain — review or edit before sending.',
    };
  }

  // Very short fragments (1-2 chars like "uh", "a") are likely accidental clips
  if (cleaned.length <= 2) {
    return {
      cleaned,
      isEmpty: false,
      isUncertain: true,
      reason: 'That sounded very short — confirm or finish your thought before sending.',
    };
  }

  return { cleaned, isEmpty: false, isUncertain: false };
}

export function prepareTtsSpeechText(
  rawText: string,
  maxChars = 780,
): { spokenText: string; wasTruncated: boolean } {
  const cleaned = rawText
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-•*]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) {
    return { spokenText: '', wasTruncated: false };
  }
  if (cleaned.length <= maxChars) {
    return { spokenText: cleaned, wasTruncated: false };
  }

  const candidate = cleaned.slice(0, maxChars);
  // Prefer ending at a clean sentence boundary (Latin or Devanagari danda)
  const sentenceMatch = candidate.match(/^([\s\S]*?[.!?।])(?:\s+[^.!?।]*)?$/);
  if (sentenceMatch && sentenceMatch[1].length >= Math.floor(maxChars * 0.45)) {
    return { spokenText: sentenceMatch[1].trim(), wasTruncated: true };
  }

  // Otherwise end at the last complete word boundary
  const lastSpace = candidate.lastIndexOf(' ');
  const safeEnd = lastSpace > Math.floor(maxChars * 0.5) ? lastSpace : maxChars;
  return {
    spokenText: `${candidate.slice(0, safeEnd).trim().replace(/[,;:\-]+$/, '')}.`,
    wasTruncated: true,
  };
}
