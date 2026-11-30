import type { LanguageMode, VoicePreferences } from '../types/pace';
import {
  evaluateTranscriptQuality,
  prepareTtsSpeechText,
  type VoiceCaptureMode,
  type VoiceErrorKind,
} from '../domain/voiceStateMachine';
import { requestAudioTranscription, requestGeminiTts } from './paceApi';

// Minimal SpeechRecognition browser types
interface SpeechRecognitionEventLike {
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [index: number]: { transcript: string; confidence: number };
    };
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as Record<string, unknown>;
  const ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  return typeof ctor === 'function' ? (ctor as new () => SpeechRecognitionLike) : null;
}

export function getVoiceCapabilities(): {
  hasWebSpeech: boolean;
  hasMediaRecorder: boolean;
  hasBrowserTts: boolean;
} {
  if (typeof window === 'undefined') {
    return { hasWebSpeech: false, hasMediaRecorder: false, hasBrowserTts: false };
  }
  return {
    hasWebSpeech: Boolean(getSpeechRecognitionCtor()),
    hasMediaRecorder:
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof MediaRecorder !== 'undefined',
    hasBrowserTts:
      'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined',
  };
}

export function resolveCaptureEngine(
  captureMode: VoiceCaptureMode = 'auto',
): 'webspeech' | 'recorder' | 'none' {
  const caps = getVoiceCapabilities();
  if (captureMode === 'recorder') {
    if (caps.hasMediaRecorder) return 'recorder';
    return caps.hasWebSpeech ? 'webspeech' : 'none';
  }
  if (captureMode === 'webspeech') {
    if (caps.hasWebSpeech) return 'webspeech';
    return caps.hasMediaRecorder ? 'recorder' : 'none';
  }
  if (caps.hasWebSpeech) return 'webspeech';
  if (caps.hasMediaRecorder) return 'recorder';
  return 'none';
}

// ==========================================
// TTS Playback Management (Zero Overlap)
// ==========================================

let activeAudioEl: HTMLAudioElement | null = null;
let activeTtsAbortController: AbortController | null = null;
let speechPlaybackToken = 0;
let activePlaybackBackend: 'gemini' | 'browser' | null = null;

export function stopSpeaking(): void {
  speechPlaybackToken += 1;

  if (activeTtsAbortController) {
    activeTtsAbortController.abort();
    activeTtsAbortController = null;
  }

  if (activeAudioEl) {
    activeAudioEl.onended = null;
    activeAudioEl.onerror = null;
    activeAudioEl.pause();
    try {
      activeAudioEl.currentTime = 0;
    } catch {
      // Ignore if audio metadata not yet loaded
    }
    activeAudioEl = null;
  }

  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore synthesis cancel errors in restricted environments
    }
  }

  activePlaybackBackend = null;
}

export function pauseSpeaking(): boolean {
  if (activePlaybackBackend === 'gemini' && activeAudioEl && !activeAudioEl.paused) {
    activeAudioEl.pause();
    return true;
  }
  if (
    activePlaybackBackend === 'browser' &&
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    window.speechSynthesis.speaking &&
    !window.speechSynthesis.paused
  ) {
    window.speechSynthesis.pause();
    return true;
  }
  return false;
}

export async function resumeSpeaking(): Promise<boolean> {
  if (activePlaybackBackend === 'gemini' && activeAudioEl && activeAudioEl.paused) {
    try {
      await activeAudioEl.play();
      return true;
    } catch {
      return false;
    }
  }
  if (
    activePlaybackBackend === 'browser' &&
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    window.speechSynthesis.paused
  ) {
    window.speechSynthesis.resume();
    return true;
  }
  return false;
}

function speakWithBrowser(
  text: string,
  language: LanguageMode,
  myToken: number,
  callbacks: {
    onStart?: () => void;
    onEnd?: () => void;
    onFailed?: () => void;
  },
): boolean {
  if (
    typeof window === 'undefined' ||
    !('speechSynthesis' in window) ||
    typeof SpeechSynthesisUtterance === 'undefined'
  ) {
    return false;
  }

  const voices = window.speechSynthesis.getVoices();
  // Headless browsers or environments without TTS voices report 0 voices and hang silently
  if (!voices || voices.length === 0) {
    return false;
  }

  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = language === 'hindi' ? 'hi-IN' : 'en-IN';
  utterance.rate = 0.98;
  utterance.pitch = 1.0;

  const preferredVoice =
    voices.find((v) =>
      v.lang.toLowerCase().startsWith(language === 'hindi' ? 'hi' : 'en-in'),
    ) ?? voices.find((v) => v.lang.toLowerCase().startsWith('en'));
  if (preferredVoice) {
    utterance.voice = preferredVoice;
  }

  let settled = false;
  activePlaybackBackend = 'browser';

  utterance.onend = () => {
    if (settled || myToken !== speechPlaybackToken) return;
    settled = true;
    activePlaybackBackend = null;
    callbacks.onEnd?.();
  };

  utterance.onerror = () => {
    if (settled || myToken !== speechPlaybackToken) return;
    settled = true;
    activePlaybackBackend = null;
    callbacks.onFailed?.();
  };

  callbacks.onStart?.();
  try {
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    activePlaybackBackend = null;
    return false;
  }
}

export async function speakMentorReply(
  text: string,
  language: LanguageMode,
  prefs: VoicePreferences,
  callbacks?: {
    onPreparing?: () => void;
    onStart?: () => void;
    onEnd?: () => void;
    onEngineUsed?: (engine: 'gemini' | 'browser' | 'none') => void;
    onFallbackNotice?: (message: string) => void;
    onError?: (kind: VoiceErrorKind, message: string) => void;
  },
): Promise<void> {
  stopSpeaking();
  const myToken = speechPlaybackToken;

  const { spokenText, wasTruncated } = prepareTtsSpeechText(text, 820);
  if (!spokenText) {
    callbacks?.onEnd?.();
    return;
  }

  if (prefs.voiceEngine === 'gemini') {
    const abortCtrl = new AbortController();
    activeTtsAbortController = abortCtrl;
    callbacks?.onPreparing?.();

    try {
      const result = await requestGeminiTts(
        { text: spokenText, language },
        abortCtrl.signal,
      );

      // Guard against stale async responses after user stopped, typed, or triggered a newer reply
      if (myToken !== speechPlaybackToken || abortCtrl.signal.aborted) {
        return;
      }

      activeTtsAbortController = null;
      const audio = new Audio(`data:${result.mimeType};base64,${result.audioBase64}`);
      activeAudioEl = audio;
      activePlaybackBackend = 'gemini';

      audio.onended = () => {
        if (myToken !== speechPlaybackToken) return;
        activeAudioEl = null;
        activePlaybackBackend = null;
        callbacks?.onEnd?.();
      };

      audio.onerror = () => {
        if (myToken !== speechPlaybackToken) return;
        activeAudioEl = null;
        activePlaybackBackend = null;
        const fellBack = speakWithBrowser(spokenText, language, myToken, {
          onStart: callbacks?.onStart,
          onEnd: callbacks?.onEnd,
          onFailed: () => {
            callbacks?.onEngineUsed?.('none');
            callbacks?.onError?.(
              'tts_failed',
              'Voice playback could not play on this device. Your full reply is visible in the conversation.',
            );
          },
        });
        if (fellBack) {
          callbacks?.onEngineUsed?.('browser');
          callbacks?.onFallbackNotice?.(
            'Switched to device voice playback for this reply.',
          );
        } else {
          callbacks?.onEngineUsed?.('none');
          callbacks?.onError?.(
            'tts_failed',
            'Voice playback could not play right now. Your full reply is shown in the conversation.',
          );
        }
      };

      callbacks?.onEngineUsed?.('gemini');
      callbacks?.onStart?.();
      if (wasTruncated) {
        callbacks?.onFallbackNotice?.(
          'Reading the key part aloud — full details remain visible in the conversation.',
        );
      }

      await audio.play();
      return;
    } catch (err) {
      if (myToken !== speechPlaybackToken || abortCtrl.signal.aborted) {
        return;
      }
      activeTtsAbortController = null;

      // Try browser synthesis if genuinely available with voices; otherwise report calm TTS recovery
      const fellBack = speakWithBrowser(spokenText, language, myToken, {
        onStart: callbacks?.onStart,
        onEnd: callbacks?.onEnd,
        onFailed: () => {
          callbacks?.onEngineUsed?.('none');
          callbacks?.onError?.(
            'tts_failed',
            'Voice service is temporarily unavailable. Your mentor reply is shown in full in the conversation.',
          );
        },
      });

      if (fellBack) {
        callbacks?.onEngineUsed?.('browser');
        callbacks?.onFallbackNotice?.(
          'PACE cloud voice was temporarily busy — using device voice for this reply.',
        );
        return;
      }

      callbacks?.onEngineUsed?.('none');
      const errMsg =
        err instanceof Error && err.message
          ? `Voice playback unavailable (${err.message}). Your full reply is visible in the conversation.`
          : 'Voice playback is temporarily unavailable. Your full reply is visible in the conversation.';
      callbacks?.onError?.('tts_failed', errMsg);
      return;
    }
  }

  // Browser TTS explicitly preferred
  const started = speakWithBrowser(spokenText, language, myToken, {
    onStart: callbacks?.onStart,
    onEnd: callbacks?.onEnd,
    onFailed: () => {
      callbacks?.onEngineUsed?.('none');
      callbacks?.onError?.(
        'tts_failed',
        'Device voice playback is not available in this browser. Reading mode stays active.',
      );
    },
  });

  if (started) {
    callbacks?.onEngineUsed?.('browser');
  } else {
    callbacks?.onEngineUsed?.('none');
    callbacks?.onError?.(
      'tts_failed',
      'Device voice playback is unavailable in this browser. Switch to PACE AI Voice in Settings or continue reading.',
    );
  }
}

// ==========================================
// Push-to-Talk Voice Capture (Single Session)
// ==========================================

export interface VoiceSessionController {
  stop: () => void;
  cancel: () => void;
  engine: 'webspeech' | 'recorder' | 'none';
}

let activeCaptureController: VoiceSessionController | null = null;
let captureSessionCounter = 0;

export function cancelActiveVoiceCapture(): void {
  if (activeCaptureController) {
    const controller = activeCaptureController;
    activeCaptureController = null;
    controller.cancel();
  }
}

function uint8ToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    parts.push(String.fromCharCode(...slice));
  }
  return btoa(parts.join(''));
}

export function startVoiceCapture(options: {
  language: LanguageMode;
  captureMode?: VoiceCaptureMode;
  onInterimTranscript: (text: string) => void;
  onFinalTranscript: (
    text: string,
    confidenceUncertain: boolean,
    uncertainReason?: string,
  ) => void;
  onTranscribingStart: () => void;
  onError: (kind: VoiceErrorKind, message: string) => void;
  onStop: () => void;
}): VoiceSessionController {
  // Always clean up any lingering capture session so mic streams can never overlap
  cancelActiveVoiceCapture();
  const sessionId = ++captureSessionCounter;

  const chosenEngine = resolveCaptureEngine(options.captureMode ?? 'auto');

  if (chosenEngine === 'none') {
    const noop: VoiceSessionController = {
      engine: 'none',
      stop: () => undefined,
      cancel: () => undefined,
    };
    options.onError(
      'unsupported_browser',
      'Voice input is not supported in this browser. You can type naturally in Hinglish, Hindi, or English below.',
    );
    options.onStop();
    return noop;
  }

  // Path A: Web Speech API (instant streaming transcript)
  if (chosenEngine === 'webspeech') {
    const RecognitionCtor = getSpeechRecognitionCtor();
    if (!RecognitionCtor) {
      options.onError(
        'unsupported_browser',
        'Live browser speech recognition is unavailable here.',
      );
      options.onStop();
      return { engine: 'none', stop: () => undefined, cancel: () => undefined };
    }

    let finalText = '';
    let latestInterim = '';
    let minConfidence: number | null = null;
    let settled = false;
    let cancelled = false;

    const recognition = new RecognitionCtor();
    recognition.lang = options.language === 'hindi' ? 'hi-IN' : 'en-IN';
    recognition.continuous = false;
    recognition.interimResults = true;

    const cleanupRef = () => {
      if (sessionId === captureSessionCounter) {
        activeCaptureController = null;
      }
    };

    recognition.onresult = (event) => {
      if (cancelled || settled || sessionId !== captureSessionCounter) return;
      let nextFinal = '';
      let nextInterim = '';
      for (let i = 0; i < event.results.length; i++) {
        const res = event.results[i];
        const alt = res[0];
        if (!alt) continue;
        if (res.isFinal) {
          nextFinal += `${alt.transcript} `;
          if (typeof alt.confidence === 'number' && alt.confidence > 0) {
            minConfidence =
              minConfidence === null
                ? alt.confidence
                : Math.min(minConfidence, alt.confidence);
          }
        } else {
          nextInterim += alt.transcript;
        }
      }
      if (nextFinal) {
        finalText = nextFinal;
      }
      latestInterim = nextInterim;
      options.onInterimTranscript((finalText + latestInterim).trim());
    };

    recognition.onerror = (event) => {
      if (cancelled || settled || sessionId !== captureSessionCounter) return;
      settled = true;
      cleanupRef();

      if (event.error === 'aborted') {
        options.onStop();
        return;
      }
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        options.onError(
          'permission_denied',
          'Microphone permission is blocked. Allow mic access in your browser bar, or type below.',
        );
      } else if (event.error === 'no-speech') {
        options.onError(
          'no_speech',
          'Didn’t catch clear speech. Tap Try again and speak calmly, or type below.',
        );
      } else if (event.error === 'network') {
        options.onError(
          'transcription_failed',
          'Browser live speech had a network hiccup. Switch to Record & Transcribe or type below.',
        );
      } else {
        options.onError(
          'transcription_failed',
          `Live speech paused (${event.error}). Try again, switch to Record & Transcribe, or type below.`,
        );
      }
      options.onStop();
    };

    recognition.onend = () => {
      if (cancelled || settled || sessionId !== captureSessionCounter) return;
      settled = true;
      cleanupRef();

      const combined = (finalText.trim() || latestInterim.trim()).trim();
      const quality = evaluateTranscriptQuality(combined, minConfidence);
      if (quality.isEmpty) {
        options.onError(
          'no_speech',
          'Didn’t catch any speech before stopping. Tap Try again or type below.',
        );
      } else {
        options.onFinalTranscript(
          quality.cleaned,
          quality.isUncertain,
          quality.reason,
        );
      }
      options.onStop();
    };

    const controller: VoiceSessionController = {
      engine: 'webspeech',
      stop: () => {
        if (!settled && !cancelled) {
          try {
            recognition.stop();
          } catch {
            settled = true;
            cleanupRef();
            options.onStop();
          }
        }
      },
      cancel: () => {
        if (cancelled) return;
        cancelled = true;
        settled = true;
        cleanupRef();
        try {
          if (typeof recognition.abort === 'function') {
            recognition.abort();
          } else {
            recognition.stop();
          }
        } catch {
          // Ignore stop/abort errors if already stopped
        }
      },
    };

    activeCaptureController = controller;

    try {
      recognition.start();
    } catch {
      settled = true;
      cleanupRef();
      options.onError(
        'transcription_failed',
        'Could not start the microphone right now. Try again or type below.',
      );
      options.onStop();
    }

    return controller;
  }

  // Path B: MediaRecorder -> Gemini 3.5 Transcribe (reliable multilingual Hinglish/Hindi fallback)
  let recorder: MediaRecorder | null = null;
  let stream: MediaStream | null = null;
  let transcribeAbortCtrl: AbortController | null = null;
  let cancelled = false;
  let stopRequested = false;
  let finished = false;
  const chunks: BlobPart[] = [];

  const releaseTracks = (targetStream?: MediaStream | null) => {
    const s = targetStream ?? stream;
    if (s) {
      s.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // Ignore already stopped track
        }
      });
    }
    if (!targetStream) {
      stream = null;
    }
  };

  const cleanupRef = () => {
    if (sessionId === captureSessionCounter) {
      activeCaptureController = null;
    }
  };

  const controller: VoiceSessionController = {
    engine: 'recorder',
    stop: () => {
      if (cancelled || finished) return;
      stopRequested = true;
      if (recorder && recorder.state === 'recording') {
        try {
          recorder.stop();
        } catch {
          releaseTracks();
          finished = true;
          cleanupRef();
          options.onStop();
        }
      } else {
        // User tapped Stop before getUserMedia resolved
        releaseTracks();
        finished = true;
        cleanupRef();
        options.onError(
          'no_speech',
          'Recording stopped before speech was captured. Tap Try again and speak for a couple of seconds.',
        );
        options.onStop();
      }
    },
    cancel: () => {
      if (cancelled) return;
      cancelled = true;
      finished = true;
      cleanupRef();
      if (transcribeAbortCtrl) {
        transcribeAbortCtrl.abort();
        transcribeAbortCtrl = null;
      }
      if (recorder && recorder.state === 'recording') {
        try {
          recorder.stop();
        } catch {
          // Ignore recorder stop error on cancel
        }
      }
      releaseTracks();
    },
  };

  activeCaptureController = controller;

  navigator.mediaDevices
    .getUserMedia({ audio: true })
    .then((mediaStream) => {
      // Critical guard: if cancelled, stopped early, or superseded while permission resolved,
      // immediately release every microphone track so the mic indicator turns off.
      if (cancelled || stopRequested || sessionId !== captureSessionCounter) {
        releaseTracks(mediaStream);
        return;
      }

      stream = mediaStream;
      const mimeType =
        typeof MediaRecorder.isTypeSupported === 'function' &&
        MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : typeof MediaRecorder.isTypeSupported === 'function' &&
              MediaRecorder.isTypeSupported('audio/mp4')
            ? 'audio/mp4'
            : 'audio/webm';

      try {
        recorder = new MediaRecorder(mediaStream, { mimeType });
      } catch {
        recorder = new MediaRecorder(mediaStream);
      }

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunks.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        releaseTracks();

        if (cancelled || sessionId !== captureSessionCounter) {
          return;
        }

        const blob = new Blob(chunks, { type: mimeType });
        if (blob.size < 400) {
          finished = true;
          cleanupRef();
          options.onError(
            'no_speech',
            'Recording was too short or silent. Speak for a second longer, or type below.',
          );
          options.onStop();
          return;
        }

        options.onTranscribingStart();
        transcribeAbortCtrl = new AbortController();

        try {
          const buffer = await blob.arrayBuffer();
          if (cancelled || sessionId !== captureSessionCounter) return;
          const audioBase64 = uint8ToBase64(new Uint8Array(buffer));
          const { transcript } = await requestAudioTranscription(
            {
              audioBase64,
              mimeType: blob.type || mimeType,
              language: options.language,
            },
            transcribeAbortCtrl.signal,
          );

          if (cancelled || sessionId !== captureSessionCounter) return;

          const quality = evaluateTranscriptQuality(transcript);
          if (quality.isEmpty) {
            options.onError(
              'no_speech',
              'Could not hear clear speech in that clip. Try speaking closer to the mic or type below.',
            );
          } else {
            options.onFinalTranscript(
              quality.cleaned,
              quality.isUncertain,
              quality.reason,
            );
          }
        } catch (err) {
          if (cancelled || sessionId !== captureSessionCounter) return;
          const isNetwork =
            err instanceof TypeError ||
            (err instanceof Error && /network|fetch|offline/i.test(err.message));
          options.onError(
            isNetwork ? 'network_error' : 'transcription_failed',
            err instanceof Error
              ? err.message
              : 'Could not transcribe that audio right now. Please try again or type below.',
          );
        } finally {
          transcribeAbortCtrl = null;
          finished = true;
          cleanupRef();
          if (!cancelled && sessionId === captureSessionCounter) {
            options.onStop();
          }
        }
      };

      recorder.start();
    })
    .catch((err: unknown) => {
      if (cancelled || sessionId !== captureSessionCounter) return;
      finished = true;
      cleanupRef();

      const errName =
        err && typeof err === 'object' && 'name' in err
          ? String((err as { name?: unknown }).name)
          : '';
      const isDenied =
        errName === 'NotAllowedError' ||
        errName === 'PermissionDeniedError' ||
        errName === 'SecurityError';

      if (isDenied) {
        options.onError(
          'permission_denied',
          'Microphone access was denied. Enable mic permission in your browser bar, or type below.',
        );
      } else {
        options.onError(
          'transcription_failed',
          'Could not access a working microphone right now. Try again or type below.',
        );
      }
      options.onStop();
    });

  return controller;
}
