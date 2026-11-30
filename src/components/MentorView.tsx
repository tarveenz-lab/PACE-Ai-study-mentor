import React, { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import {
  Check,
  Keyboard,
  Lightbulb,
  Mic,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { formatLocalDate, getBacklogTasks } from '../domain/paceEngine';
import { buildMentorContextPacket } from '../domain/mentorIntelligence';
import {
  findLatestMentorMessageId,
  findMatchingTodayTaskForCommitment,
  getMentorUiCopy,
  getNextLanguageMode,
  getShortLanguageLabel,
  resolveCalmMentorFoldState,
  resolveMentorPresenceStatus,
  shouldShowRisingVoiceSheet,
} from '../domain/mentorUx';
import {
  buildVoiceError,
  canAcceptMicTap,
  createInitialVoiceState,
  reduceVoiceState,
  type VoiceCaptureMode,
} from '../domain/voiceStateMachine';
import { isValidCommitmentConfirmationForFold } from '../domain/foldStates';
import { sendMentorChat } from '../services/paceApi';
import {
  cancelActiveVoiceCapture,
  getVoiceCapabilities,
  pauseSpeaking,
  resolveCaptureEngine,
  resumeSpeaking,
  speakMentorReply,
  startVoiceCapture,
  stopSpeaking,
  type VoiceSessionController,
} from '../services/voiceService';
import type {
  CheckInKind,
  LanguageMode,
  MentorMessage,
  PaceAppState,
  SessionStartDraft,
  SuggestedCommitment,
} from '../types/pace';
import { Fold } from './fold/Fold';
import { useFold } from './fold/FoldController';
import { MentorOverflowMenu } from './mentor/MentorOverflowMenu';
import { MentorVoiceSheet } from './mentor/MentorVoiceSheet';

interface MentorViewProps {
  state: PaceAppState;
  initialPrompt?: string | null;
  initialCheckIn?: { kind: CheckInKind; prompt: string } | null;
  onClearInitialIntent: () => void;
  onChangeLanguage: (lang: LanguageMode) => void;
  onToggleAutoSpeak: (enabled: boolean) => void;
  onAppendMessages: (msgs: MentorMessage[]) => void;
  onAcceptCommitment: (messageId: string, commitment: SuggestedCommitment) => void;
  onOpenReplan: () => void;
  onStartStudySession: (draft: SessionStartDraft) => void;
}

const LONG_SPEECH_CALM_MS = 7000;

export const MentorView: React.FC<MentorViewProps> = ({
  state,
  initialPrompt,
  initialCheckIn,
  onClearInitialIntent,
  onChangeLanguage,
  onToggleAutoSpeak,
  onAppendMessages,
  onAcceptCommitment,
  onOpenReplan,
  onStartStudySession,
}) => {
  const [inputText, setInputText] = useState('');
  const [voice, dispatchVoice] = useReducer(
    reduceVoiceState,
    'auto' as VoiceCaptureMode,
    createInitialVoiceState,
  );
  const [replanNotice, setReplanNotice] = useState<string | null>(null);
  const [playbackNotice, setPlaybackNotice] = useState<string | null>(null);
  const [showMobilePrompts, setShowMobilePrompts] = useState(false);
  const [isLongSpeechCalmed, setIsLongSpeechCalmed] = useState(false);
  const [activeCheckIn, setActiveCheckIn] = useState<{
    kind: CheckInKind;
    prompt: string;
  } | null>(initialCheckIn ?? null);

  const { foldState, reportVoiceActivity, triggerEncouragement } = useFold();

  const voiceControllerRef = useRef<VoiceSessionController | null>(null);
  const threadContainerRef = useRef<HTMLDivElement | null>(null);
  const latestMessageRef = useRef<HTMLDivElement | null>(null);
  const latestMentorMessageRef = useRef<HTMLDivElement | null>(null);
  const prevMessageCountRef = useRef(state.messages.length);
  const chatInputRef = useRef<HTMLInputElement | null>(null);
  const reviewInputRef = useRef<HTMLInputElement | null>(null);
  const consumedInitialRef = useRef(false);
  const sendingLockRef = useRef(false);
  const lastSpokenReplyRef = useRef<{
    id: string;
    text: string;
    language: LanguageMode;
  } | null>(null);
  const voicePrefsRef = useRef(state.voicePrefs);

  useEffect(() => {
    voicePrefsRef.current = state.voicePrefs;
  }, [state.voicePrefs]);

  // Synchronize live voice interaction state with FoldController
  useEffect(() => {
    reportVoiceActivity(voice.status, voice.isSpeechPaused);
  }, [voice.status, voice.isSpeechPaused, reportVoiceActivity]);

  // Gently calm Fold motion during long spoken explanations (>7s)
  useEffect(() => {
    if (voice.status === 'speaking' && !voice.isSpeechPaused) {
      setIsLongSpeechCalmed(false);
      const timer = window.setTimeout(() => {
        setIsLongSpeechCalmed(true);
      }, LONG_SPEECH_CALM_MS);
      return () => window.clearTimeout(timer);
    }
    setIsLongSpeechCalmed(false);
    return undefined;
  }, [voice.status, voice.isSpeechPaused, voice.activeSpeakingMessageId]);

  // Reset Fold voice state cleanly when exiting Mentor view
  useEffect(() => {
    return () => {
      reportVoiceActivity('idle', false);
    };
  }, [reportVoiceActivity]);

  const capabilities = getVoiceCapabilities();
  const todayStr = formatLocalDate(new Date());
  const todayTasks = state.tasks.filter((t) => t.date === todayStr);
  const backlogTasks = getBacklogTasks(state.tasks, todayStr);
  const weakTopics = state.syllabus.filter((t) => t.isWeak);
  const language = state.profile.language;
  const copy = useMemo(() => getMentorUiCopy(language), [language]);

  const calmFoldState = resolveCalmMentorFoldState(foldState, isLongSpeechCalmed);
  const presenceStatus = resolveMentorPresenceStatus({
    language,
    foldState: calmFoldState,
    voiceStatus: voice.status,
    processingPhase: voice.processingPhase,
    isSpeechPaused: voice.isSpeechPaused,
  });

  const isVoiceSheetOpen = shouldShowRisingVoiceSheet(
    voice.status,
    voice.processingPhase,
  );
  const latestMentorMessageId = useMemo(
    () => findLatestMentorMessageId(state.messages),
    [state.messages],
  );
  const isProcessing = voice.status === 'processing';
  const showCaptureModeToggle =
    capabilities.hasWebSpeech && capabilities.hasMediaRecorder;

  // Scroll the conversation container directly to the latest exchange on mount
  useEffect(() => {
    const container = threadContainerRef.current;
    if (container) {
      container.scrollTop = container.scrollHeight;
    }
  }, []);

  // When the Voice Focus Sheet rises, pin PACE's latest response cleanly at the top of the visible upper area
  useEffect(() => {
    if (!isVoiceSheetOpen) return;
    const pinLatestReply = () => {
      const container = threadContainerRef.current;
      const latestMentorEl = latestMentorMessageRef.current;
      if (container && latestMentorEl) {
        const delta =
          latestMentorEl.getBoundingClientRect().top -
          container.getBoundingClientRect().top;
        container.scrollTop = Math.max(0, container.scrollTop + delta - 12);
      }
    };
    const rafId = window.requestAnimationFrame(pinLatestReply);
    return () => window.cancelAnimationFrame(rafId);
  }, [isVoiceSheetOpen, latestMentorMessageId]);

  // Scroll cleanly when new messages arrive: align the start of a long new mentor reply into view
  useEffect(() => {
    const container = threadContainerRef.current;
    if (!container) return;

    if (state.messages.length > prevMessageCountRef.current) {
      const lastMsg = state.messages[state.messages.length - 1];
      const latestEl = latestMessageRef.current;

      if (lastMsg?.role === 'mentor' && latestEl) {
        const delta =
          latestEl.getBoundingClientRect().top -
          container.getBoundingClientRect().top;
        const targetTop = Math.max(0, container.scrollTop + delta - 16);
        // Only jump to message start if the reply is taller than half the viewport; otherwise scroll to bottom
        if (latestEl.offsetHeight > container.clientHeight * 0.55) {
          container.scrollTop = targetTop;
        } else {
          container.scrollTop = container.scrollHeight;
        }
      } else {
        container.scrollTop = container.scrollHeight;
      }
    }
    prevMessageCountRef.current = state.messages.length;
  }, [state.messages]);

  // Also keep the inline thinking indicator visible inside the thread
  useEffect(() => {
    if (isProcessing && threadContainerRef.current) {
      threadContainerRef.current.scrollTop = threadContainerRef.current.scrollHeight;
    }
  }, [isProcessing]);

  // Always release microphone tracks & audio on unmount
  useEffect(() => {
    return () => {
      voiceControllerRef.current?.cancel();
      voiceControllerRef.current = null;
      cancelActiveVoiceCapture();
      stopSpeaking();
    };
  }, []);

  const playMentorAudio = async (
    replyText: string,
    replyLanguage: LanguageMode,
    messageId: string,
  ) => {
    lastSpokenReplyRef.current = {
      id: messageId,
      text: replyText,
      language: replyLanguage,
    };
    setPlaybackNotice(null);

    await speakMentorReply(replyText, replyLanguage, voicePrefsRef.current, {
      onPreparing: () => {
        dispatchVoice({ type: 'BEGIN_PREPARING_AUDIO' });
      },
      onStart: () => {
        dispatchVoice({ type: 'BEGIN_SPEAKING', messageId });
      },
      onEnd: () => {
        dispatchVoice({ type: 'STOP_SPEAKING' });
      },
      onFallbackNotice: (notice) => {
        setPlaybackNotice(notice);
      },
      onError: (_kind, message) => {
        dispatchVoice({
          type: 'SET_ERROR',
          error: buildVoiceError('tts_failed', message),
        });
      },
    });
  };

  const sendToMentor = async (
    rawText: string,
    options?: { isRetry?: boolean },
  ) => {
    const trimmed = rawText.trim();
    if (!trimmed || sendingLockRef.current || voice.status === 'processing') return;

    sendingLockRef.current = true;
    voiceControllerRef.current?.cancel();
    voiceControllerRef.current = null;
    stopSpeaking();
    setReplanNotice(null);
    setPlaybackNotice(null);
    setShowMobilePrompts(false);

    let historyForApi: Pick<MentorMessage, 'role' | 'text'>[];

    if (options?.isRetry) {
      const lastMsg = state.messages[state.messages.length - 1];
      const priorMessages =
        lastMsg?.role === 'student' && lastMsg.text.trim() === trimmed
          ? state.messages.slice(0, -1)
          : state.messages;
      historyForApi = priorMessages.map((m) => ({
        role: m.role,
        text: m.text,
      }));
    } else {
      setInputText('');
      historyForApi = state.messages.map((m) => ({
        role: m.role,
        text: m.text,
      }));
      const studentMsg: MentorMessage = {
        id: `msg-stu-${Date.now()}`,
        role: 'student',
        text: trimmed,
        language,
        timestamp: new Date().toISOString(),
      };
      onAppendMessages([studentMsg]);
    }

    dispatchVoice({ type: 'BEGIN_THINKING' });

    try {
      const mentorContext = buildMentorContextPacket({
        profile: state.profile,
        todayDate: todayStr,
        tasks: state.tasks,
        syllabus: state.syllabus,
        recentMocks: state.mockTests,
        messages: state.messages,
        language,
        activeSession: state.activeSession,
        activeBreak: state.activeBreak,
        sessionHistory: state.sessionHistory,
        lastSessionEvent: state.lastSessionEvent,
        nowMs: Date.now(),
      });

      const result = await sendMentorChat({
        userMessage: trimmed,
        language,
        profile: state.profile,
        todayDate: todayStr,
        todayTasks,
        backlogTasks,
        weakTopics,
        recentMocks: state.mockTests,
        history: historyForApi,
        mentorContext,
        checkInContext: activeCheckIn,
      });

      const mentorMsg: MentorMessage = {
        id: `msg-men-${Date.now()}`,
        role: 'mentor',
        text: result.reply,
        mode: result.mode,
        language,
        timestamp: new Date().toISOString(),
        assessment: result.frameworkAssessment,
        suggestedCommitment: result.suggestedCommitment,
      };

      onAppendMessages([mentorMsg]);
      setActiveCheckIn(null);
      sendingLockRef.current = false;

      if (result.shouldOpenReplan) {
        setReplanNotice(copy.replanPromptLabel);
      }

      if (voicePrefsRef.current.autoSpeak) {
        await playMentorAudio(result.reply, language, mentorMsg.id);
      } else {
        dispatchVoice({ type: 'RESET_TO_IDLE' });
      }
    } catch (err) {
      sendingLockRef.current = false;
      const errMessage =
        err instanceof Error ? err.message : 'Could not reach PACE right now.';
      const isNetwork =
        err instanceof TypeError || /network|fetch|offline|timeout/i.test(errMessage);

      dispatchVoice({
        type: 'SET_ERROR',
        error: buildVoiceError(
          isNetwork ? 'network_error' : 'chat_failed',
          errMessage,
        ),
        failedMessage: trimmed,
      });
    }
  };

  // Handle pre-filled intent from Today / Focus / Syllabus / Reflection / Check-in
  useEffect(() => {
    if (consumedInitialRef.current) return;
    if (initialPrompt) {
      consumedInitialRef.current = true;
      onClearInitialIntent();
      void sendToMentor(initialPrompt);
    } else if (initialCheckIn) {
      consumedInitialRef.current = true;
      setActiveCheckIn(initialCheckIn);
      onAppendMessages([
        {
          id: `msg-checkin-${Date.now()}`,
          role: 'mentor',
          mode: 'accountability',
          language,
          timestamp: new Date().toISOString(),
          text: initialCheckIn.prompt,
          isCheckIn: true,
          checkInKind: initialCheckIn.kind,
        },
      ]);
      onClearInitialIntent();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPrompt, initialCheckIn]);

  const startListeningSession = (overrideMode?: VoiceCaptureMode) => {
    const nowMs = Date.now();
    if (!canAcceptMicTap(voice, nowMs)) return;

    stopSpeaking();
    setPlaybackNotice(null);
    setShowMobilePrompts(false);

    const modeToUse = overrideMode ?? voice.captureMode;
    const engine = resolveCaptureEngine(modeToUse);

    if (engine === 'none') {
      dispatchVoice({
        type: 'SET_ERROR',
        error: buildVoiceError('unsupported_browser'),
      });
      return;
    }

    dispatchVoice({ type: 'START_LISTENING', nowMs, engine });

    voiceControllerRef.current = startVoiceCapture({
      language,
      captureMode: modeToUse,
      onInterimTranscript: (text) => {
        dispatchVoice({ type: 'UPDATE_LIVE_TRANSCRIPT', text });
      },
      onTranscribingStart: () => {
        dispatchVoice({ type: 'BEGIN_TRANSCRIBING' });
      },
      onFinalTranscript: (text, confidenceUncertain, uncertainReason) => {
        voiceControllerRef.current = null;
        if (confidenceUncertain) {
          dispatchVoice({
            type: 'TRANSCRIPT_NEEDS_REVIEW',
            transcript: text,
            reason: uncertainReason,
          });
          setTimeout(() => reviewInputRef.current?.focus(), 0);
        } else {
          void sendToMentor(text);
        }
      },
      onError: (kind, msg) => {
        voiceControllerRef.current = null;
        const canOfferRecorder =
          engine === 'webspeech' &&
          capabilities.hasMediaRecorder &&
          (kind === 'transcription_failed' || kind === 'no_speech');

        dispatchVoice({
          type: 'SET_ERROR',
          error: buildVoiceError(kind, msg, {
            hasRecorderFallback: canOfferRecorder,
          }),
        });
      },
      onStop: () => {
        voiceControllerRef.current = null;
      },
    });
  };

  const handleStopListening = () => {
    if (voice.status !== 'listening') return;
    voiceControllerRef.current?.stop();
  };

  const handleCancelListening = () => {
    const isCapturingOrTranscribing =
      voice.status === 'listening' ||
      (voice.status === 'processing' && voice.processingPhase === 'transcribing');
    if (!isCapturingOrTranscribing) return;
    voiceControllerRef.current?.cancel();
    voiceControllerRef.current = null;
    dispatchVoice({ type: 'CANCEL_LISTENING' });
  };

  const handlePauseOrResumeSpeech = () => {
    if (voice.status !== 'speaking') return;
    if (voice.isSpeechPaused) {
      void resumeSpeaking().then((resumed) => {
        if (resumed) {
          dispatchVoice({ type: 'RESUME_SPEAKING' });
        } else {
          stopSpeaking();
          dispatchVoice({ type: 'STOP_SPEAKING' });
        }
      });
    } else {
      const paused = pauseSpeaking();
      if (paused) {
        dispatchVoice({ type: 'PAUSE_SPEAKING' });
      } else {
        stopSpeaking();
        dispatchVoice({ type: 'STOP_SPEAKING' });
      }
    }
  };

  const handleStopSpeech = () => {
    stopSpeaking();
    dispatchVoice({ type: 'STOP_SPEAKING' });
  };

  const handleTypingInteraction = () => {
    if (voice.status === 'listening') {
      voiceControllerRef.current?.cancel();
      voiceControllerRef.current = null;
      dispatchVoice({ type: 'TYPING_STARTED' });
    } else if (
      voice.status === 'speaking' ||
      (voice.status === 'processing' && voice.processingPhase === 'preparing_audio')
    ) {
      stopSpeaking();
      dispatchVoice({ type: 'TYPING_STARTED' });
    } else if (voice.status === 'error' && voice.error?.kind !== 'chat_failed') {
      dispatchVoice({ type: 'TYPING_STARTED' });
    }
  };

  const focusTextFallback = () => {
    if (isVoiceSheetOpen) {
      handleCancelListening();
    }
    if (voice.status === 'error' && voice.error?.kind !== 'chat_failed') {
      dispatchVoice({ type: 'CLEAR_ERROR' });
    }
    setTimeout(() => chatInputRef.current?.focus(), 0);
  };

  const replayMessage = (msg: MentorMessage) => {
    if (voice.status === 'speaking' && voice.activeSpeakingMessageId === msg.id) {
      handleStopSpeech();
      return;
    }
    if (voice.status === 'listening') {
      handleCancelListening();
    }
    void playMentorAudio(msg.text, msg.language ?? language, msg.id);
  };

  const handleErrorRetry = () => {
    if (!voice.error) return;
    if (
      (voice.error.kind === 'chat_failed' || voice.error.kind === 'network_error') &&
      voice.lastFailedMessage
    ) {
      void sendToMentor(voice.lastFailedMessage, { isRetry: true });
      return;
    }
    if (voice.error.kind === 'tts_failed' && lastSpokenReplyRef.current) {
      const last = lastSpokenReplyRef.current;
      void playMentorAudio(last.text, last.language, last.id);
      return;
    }
    startListeningSession();
  };

  const handleSwitchToRecorder = () => {
    dispatchVoice({ type: 'SET_CAPTURE_MODE', mode: 'recorder' });
    dispatchVoice({ type: 'CLEAR_ERROR' });
    startListeningSession('recorder');
  };

  const handleOpenStandaloneSession = () => {
    onStartStudySession({
      origin: 'mentor',
      durationMin: state.sessionPrefs.defaultDurationMin,
    });
  };

  const shouldDisplayStarterChips =
    !isVoiceSheetOpen &&
    voice.status === 'idle' &&
    (state.messages.length <= 1 || showMobilePrompts);

  const hasTypedText = inputText.trim().length > 0;
  const isHindi = language === 'hindi';

  return (
    <div
      data-testid="mentor-workspace"
      className="flex min-h-0 flex-1 flex-col pb-[calc(4rem+env(safe-area-inset-bottom,0px))] md:mx-auto md:block md:w-full md:max-w-6xl md:px-6 md:pb-10 md:pt-7"
    >
      {/* Desktop Header (clean 2-zone row, zero clinical mode tags) */}
      <div className="hidden items-center justify-between gap-4 md:mb-5 md:flex">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#1E2554]">
            Talk to PACE
          </h1>
          <p className="mt-0.5 text-xs text-[#5A6070]">
            Remembers your {state.profile.exam} plan, sessions, and backlog
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div
            role="group"
            aria-label="Conversation language"
            className="flex items-center gap-1 rounded-xl bg-[#ECEAE4] p-1"
          >
            {(
              [
                { id: 'hinglish', label: 'Hinglish' },
                { id: 'english', label: 'English' },
                { id: 'hindi', label: 'हिंदी' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeLanguage(opt.id)}
                className={`min-h-[36px] rounded-lg px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  language === opt.id
                    ? 'bg-white text-[#1E2554] shadow-2xs'
                    : 'text-[#5A6070] hover:text-[#1A1D26]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              const next = !state.voicePrefs.autoSpeak;
              onToggleAutoSpeak(next);
              if (!next) handleStopSpeech();
            }}
            aria-label={
              state.voicePrefs.autoSpeak
                ? 'Mute automatic mentor voice replies'
                : 'Enable automatic mentor voice replies'
            }
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#DDDAD2] bg-white px-3.5 text-xs font-medium text-[#454B59] transition-colors hover:bg-[#F8F7F4] whitespace-nowrap"
          >
            {state.voicePrefs.autoSpeak ? (
              <>
                <Volume2 className="h-4 w-4 text-[#4355D6]" aria-hidden="true" />
                <span>{copy.voiceOnLabel}</span>
              </>
            ) : (
              <>
                <VolumeX className="h-4 w-4 text-[#646A7A]" aria-hidden="true" />
                <span>{copy.mutedLabel}</span>
              </>
            )}
          </button>

          <MentorOverflowMenu
            copy={copy}
            captureMode={voice.captureMode}
            showCaptureModeToggle={showCaptureModeToggle}
            onChangeCaptureMode={(mode) =>
              dispatchVoice({ type: 'SET_CAPTURE_MODE', mode })
            }
            onOpenReplan={onOpenReplan}
            onStartOpenSession={handleOpenStandaloneSession}
          />
        </div>
      </div>

      {/* Mobile Compact 52px Fold Header Strip (directly under TopNavigation) */}
      <div
        data-testid="mentor-mobile-presence-bar"
        className="flex h-[52px] shrink-0 items-center justify-between gap-2 border-b border-[#EDE5DC] bg-[#FEF6F3] px-3.5 md:mb-3 md:rounded-2xl md:border lg:hidden"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          {!isVoiceSheetOpen && (
            <Fold
              state={calmFoldState}
              size="xs"
              variant="seamless"
              testId="mentor-fold"
            />
          )}
          <div className="min-w-0">
            <p
              aria-live="polite"
              data-testid="mentor-presence-status"
              className="truncate font-display text-[13px] font-semibold leading-tight text-[#1E2554]"
            >
              {isVoiceSheetOpen ? 'PACE' : presenceStatus}
            </p>
            <p className="truncate text-[11px] leading-tight text-[#646A7A]">
              {state.profile.exam} mentor
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            data-testid="mobile-language-cycle-btn"
            aria-label={`Switch conversation language (current: ${language})`}
            onClick={() => onChangeLanguage(getNextLanguageMode(language))}
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl px-2.5 text-xs font-semibold text-[#1E2554] transition-colors hover:bg-black/5 whitespace-nowrap"
          >
            {getShortLanguageLabel(language)}
          </button>

          <button
            type="button"
            data-testid="mobile-voice-toggle-btn"
            onClick={() => {
              const next = !state.voicePrefs.autoSpeak;
              onToggleAutoSpeak(next);
              if (!next) handleStopSpeech();
            }}
            aria-label={
              state.voicePrefs.autoSpeak
                ? 'Mute automatic mentor voice replies'
                : 'Enable automatic mentor voice replies'
            }
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#454B59] transition-colors hover:bg-black/5"
          >
            {state.voicePrefs.autoSpeak ? (
              <Volume2 className="h-[18px] w-[18px] text-[#4355D6]" aria-hidden="true" />
            ) : (
              <VolumeX className="h-[18px] w-[18px] text-[#646A7A]" aria-hidden="true" />
            )}
          </button>

          <MentorOverflowMenu
            copy={copy}
            captureMode={voice.captureMode}
            showCaptureModeToggle={showCaptureModeToggle}
            onChangeCaptureMode={(mode) =>
              dispatchVoice({ type: 'SET_CAPTURE_MODE', mode })
            }
            onOpenReplan={onOpenReplan}
            onStartOpenSession={handleOpenStandaloneSession}
          />
        </div>
      </div>

      {/* Main Content Area: Viewport-Locked Dialogue Canvas on Mobile, Balanced 2-Column on Desktop */}
      <div className="flex min-h-0 flex-1 flex-col lg:grid lg:grid-cols-12 lg:items-start lg:gap-6">
        {/* Primary Dialogue Column */}
        <section
          aria-label="Mentor conversation"
          data-testid="mentor-conversation-section"
          className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-[#F8F7F4] md:rounded-3xl md:border md:border-[#E7E5E0] md:bg-white lg:col-span-8 lg:h-[calc(100vh-205px)] lg:min-h-[540px] lg:max-h-[690px]"
        >
          {/* Scrollable Conversation Thread */}
          <div
            ref={threadContainerRef}
            data-testid="mentor-thread-scroll"
            className="relative min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5"
          >
            {state.messages.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <p className="font-display text-base font-semibold text-[#1E2554]">
                  {copy.emptyHeading}
                </p>
                <p className="mt-1.5 max-w-xs text-sm leading-relaxed text-[#5A6070]">
                  {copy.emptySubtext}
                </p>
              </div>
            ) : (
              state.messages.map((msg, index) => {
                const isMentor = msg.role === 'mentor';
                const isLatest = index === state.messages.length - 1;
                const isLatestMentor = msg.id === latestMentorMessageId;
                const isThisMsgSpeaking =
                  voice.status === 'speaking' &&
                  voice.activeSpeakingMessageId === msg.id;

                const matchingTodayTask =
                  isMentor && msg.suggestedCommitment && !msg.commitmentAccepted
                    ? findMatchingTodayTaskForCommitment(
                        state.tasks,
                        msg.suggestedCommitment,
                        todayStr,
                      )
                    : null;

                return (
                  <div
                    key={msg.id}
                    ref={(node) => {
                      if (isLatest) latestMessageRef.current = node;
                      if (isLatestMentor) latestMentorMessageRef.current = node;
                    }}
                    data-testid="mentor-message"
                    data-message-role={msg.role}
                    data-latest-mentor={isLatestMentor ? 'true' : undefined}
                    className={`flex flex-col ${isMentor ? 'items-start' : 'items-end'}`}
                  >
                    {isMentor && (
                      <div className="mb-1 flex items-center gap-2 text-xs text-[#646A7A]">
                        <span className="font-semibold text-[#1E2554]">PACE</span>
                        {msg.isCheckIn && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Check-in</span>
                          </>
                        )}
                      </div>
                    )}

                    <div
                      className={`max-w-[92%] rounded-2xl px-4 py-3 text-[15px] sm:max-w-[85%] ${
                        isHindi ? 'leading-[1.65]' : 'leading-relaxed'
                      } ${
                        isMentor
                          ? 'border border-[#ECE9E2] bg-white text-[#1A1D26] md:border-transparent md:bg-[#F5F4F0]'
                          : 'bg-[#4355D6] text-white'
                      }`}
                    >
                      <p className="whitespace-pre-wrap">{msg.text}</p>

                      {isMentor && (
                        <div className="mt-2 flex items-center gap-2 border-t border-black/5 pt-1.5">
                          <button
                            type="button"
                            onClick={() => replayMessage(msg)}
                            aria-label={
                              isThisMsgSpeaking
                                ? 'Stop playing PACE message'
                                : 'Play PACE message aloud'
                            }
                            className="-ml-2 inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-[#4355D6] transition-colors hover:bg-[#EEF0FD]/60"
                          >
                            {isThisMsgSpeaking ? (
                              <>
                                <Square
                                  className="h-3 w-3 fill-current"
                                  aria-hidden="true"
                                />
                                <span>{copy.stopLabel}</span>
                              </>
                            ) : (
                              <>
                                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>{copy.listenLabel}</span>
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Conversational Actionable Commitment Card */}
                    {isMentor && msg.suggestedCommitment && (
                      <div
                        data-testid="mentor-commitment-card"
                        className="mt-2.5 w-full max-w-[92%] rounded-2xl border border-[#D8DEFA] bg-[#F3F5FE] p-4 sm:max-w-[85%]"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs text-[#5A6070] tabular-nums">
                          <span className="font-medium text-[#4355D6]">
                            {msg.suggestedCommitment.subject} · {msg.suggestedCommitment.durationMin} min
                          </span>
                          <span>{msg.suggestedCommitment.startsInLabel}</span>
                        </div>

                        <p className="mt-1 font-display text-[15px] font-semibold leading-snug text-[#1E2554]">
                          {msg.suggestedCommitment.title}
                        </p>

                        <div className="mt-3.5 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            data-testid="mentor-commitment-start-session-btn"
                            onClick={() => {
                              const c = msg.suggestedCommitment!;
                              onStartStudySession({
                                origin: 'mentor',
                                taskTitle: c.title,
                                subject: c.subject,
                                topic: c.title,
                                goal: c.title,
                                durationMin: c.durationMin,
                              });
                            }}
                            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#4355D6] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#3746BC] whitespace-nowrap"
                          >
                            <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                            <span>
                              {copy.startSessionLabel(msg.suggestedCommitment.durationMin)}
                            </span>
                          </button>

                          {msg.commitmentAccepted ? (
                            <span
                              data-testid="mentor-commitment-confirmed"
                              className="inline-flex min-h-[44px] items-center gap-1.5 px-2 text-xs font-semibold text-[#2D7A56]"
                            >
                              <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                              <span>{copy.committedLabel}</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              data-testid="mentor-confirm-commitment-btn"
                              onClick={() => {
                                const shouldEncourage =
                                  isValidCommitmentConfirmationForFold(
                                    msg.commitmentAccepted,
                                  );
                                onAcceptCommitment(msg.id, msg.suggestedCommitment!);
                                if (shouldEncourage) {
                                  triggerEncouragement('commitment_confirmed');
                                }
                              }}
                              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#C9D1F5] bg-white px-4 py-2 text-xs font-semibold text-[#1E2554] transition-colors hover:bg-[#FAF9F6] whitespace-nowrap"
                            >
                              <Check className="h-3.5 w-3.5 text-[#4355D6]" aria-hidden="true" />
                              <span>
                                {matchingTodayTask
                                  ? copy.commitUpdateLabel(msg.suggestedCommitment.durationMin)
                                  : copy.commitAddLabel(msg.suggestedCommitment.durationMin)}
                              </span>
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {/* Inline Thinking / Transcribing indicator */}
            {isProcessing && voice.processingPhase !== 'preparing_audio' && (
              <div className="flex justify-start" role="status" aria-live="polite">
                <div className="rounded-2xl border border-[#ECE9E2] bg-white px-4 py-3 text-sm text-[#5A6070] md:border-transparent md:bg-[#F5F4F0]">
                  {voice.processingPhase === 'transcribing'
                    ? copy.transcribingInline
                    : copy.thinkingInline}
                </div>
              </div>
            )}

            {/* Conversational Replan Suggestion (inline inside dialogue) */}
            {replanNotice && (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#D8DEFA] bg-[#F3F5FE] px-4 py-3 text-xs text-[#1E2554]"
              >
                <span>PACE can rebalance today’s workload with realistic trade-offs.</span>
                <button
                  type="button"
                  onClick={onOpenReplan}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white px-3 font-semibold text-[#4355D6] border border-[#C9D1F5] hover:bg-[#FAF9F6] whitespace-nowrap"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{replanNotice}</span>
                </button>
              </div>
            )}
          </div>

          {/* Contextual Inline Panels Docked Cleanly Above Composer */}
          <div className="shrink-0 space-y-2 px-3 pb-2 md:px-5">
            {/* Uncertain speech review & inline edit card */}
            {voice.pendingReviewTranscript !== null && (
              <div
                role="region"
                aria-label="Review uncertain voice transcript"
                data-testid="transcript-review-panel"
                className="rounded-2xl border border-[#EED9B8] bg-[#FEF9EE] p-3.5 text-xs text-[#6B430C]"
              >
                <p className="font-semibold">{copy.reviewTranscriptHeading}</p>
                {voice.pendingReviewReason && (
                  <p className="mt-0.5 text-[#7B5218]">{voice.pendingReviewReason}</p>
                )}
                <label htmlFor="review-transcript-input" className="sr-only">
                  Edit voice transcript before sending
                </label>
                <input
                  ref={reviewInputRef}
                  id="review-transcript-input"
                  type="text"
                  value={voice.pendingReviewTranscript}
                  onChange={(e) =>
                    dispatchVoice({
                      type: 'UPDATE_REVIEW_TRANSCRIPT',
                      transcript: e.target.value,
                    })
                  }
                  className="mt-2 min-h-[44px] w-full rounded-xl border border-[#E4C99E] bg-white px-3 text-sm text-[#1A1D26] focus:border-[#4355D6] focus:outline-none"
                />
                <div className="mt-2.5 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={!voice.pendingReviewTranscript.trim() || isProcessing}
                    onClick={() => {
                      const edited = voice.pendingReviewTranscript?.trim() ?? '';
                      if (edited) void sendToMentor(edited);
                    }}
                    className="min-h-[44px] rounded-xl bg-[#1E2554] px-4 py-2 font-semibold text-white hover:bg-[#2C3570] disabled:opacity-40"
                  >
                    {copy.confirmAndSendLabel}
                  </button>
                  <button
                    type="button"
                    onClick={() => dispatchVoice({ type: 'DISCARD_REVIEW_TRANSCRIPT' })}
                    className="min-h-[44px] rounded-xl border border-[#DDDAD2] bg-white px-4 py-2 font-medium text-[#454B59] hover:bg-[#F8F7F4]"
                  >
                    {copy.discardLabel}
                  </button>
                </div>
              </div>
            )}

            {/* Calm Voice Error Recovery Panel (never blocks conversation above) */}
            {voice.status === 'error' && voice.error && (
              <div
                role="alert"
                data-testid="voice-error-panel"
                className="rounded-2xl border border-[#EED9B8] bg-[#FEF9EE] p-3.5 text-xs text-[#6B430C]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-[#5C390A]">{voice.error.title}</p>
                    <p className="mt-0.5 leading-relaxed">{voice.error.message}</p>
                  </div>
                  <button
                    type="button"
                    aria-label="Dismiss voice notice"
                    onClick={() => dispatchVoice({ type: 'CLEAR_ERROR' })}
                    className="flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-lg text-[#7B5218] hover:bg-black/5"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {voice.error.canRetry && (
                    <button
                      type="button"
                      onClick={handleErrorRetry}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#1E2554] px-3.5 py-2 font-semibold text-white hover:bg-[#2C3570]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {voice.error.kind === 'chat_failed' ||
                        voice.error.kind === 'network_error'
                          ? 'Retry sending'
                          : voice.error.kind === 'tts_failed'
                            ? 'Retry voice'
                            : 'Try again'}
                      </span>
                    </button>
                  )}

                  {voice.error.canSwitchToRecorder && (
                    <button
                      type="button"
                      onClick={handleSwitchToRecorder}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#D4DAFA] bg-white px-3.5 py-2 font-semibold text-[#4355D6] hover:bg-[#EEF0FD]/50"
                    >
                      <span>Use {copy.recordTranscribeLabel}</span>
                    </button>
                  )}

                  {voice.error.canContinueTextOnly && (
                    <button
                      type="button"
                      onClick={() => dispatchVoice({ type: 'CLEAR_ERROR' })}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#DDDAD2] bg-white px-3.5 py-2 font-medium text-[#454B59] hover:bg-[#F8F7F4]"
                    >
                      <span>Continue reading</span>
                    </button>
                  )}

                  {voice.error.canFocusText && (
                    <button
                      type="button"
                      onClick={focusTextFallback}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#DDDAD2] bg-white px-3.5 py-2 font-medium text-[#454B59] hover:bg-[#F8F7F4]"
                    >
                      <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{copy.typeInsteadLabel}</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Compact Speaking Playback Bar (smoothly lowers from Voice Sheet while reply is read) */}
            {voice.status === 'speaking' && (
              <div
                data-testid="mentor-speaking-bar"
                className="mentor-bar-enter flex items-center justify-between gap-2 rounded-2xl border border-[#DDE4F8] bg-[#F5F7FE] px-3.5 py-2"
              >
                <span className="truncate text-xs font-medium text-[#1E2554]">
                  {voice.isSpeechPaused ? copy.pausedSpeechStatus : copy.speakingStatus}
                </span>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handlePauseOrResumeSpeech}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#D4DAFA] bg-white px-3 text-xs font-semibold text-[#1E2554] hover:bg-[#FAF9F6] whitespace-nowrap"
                  >
                    {voice.isSpeechPaused ? (
                      <>
                        <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                        <span>{copy.resumeLabel}</span>
                      </>
                    ) : (
                      <>
                        <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{copy.pauseLabel}</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleStopSpeech}
                    aria-label="Stop PACE voice"
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#1E2554] px-3 text-xs font-semibold text-white hover:bg-[#2C3570] whitespace-nowrap"
                  >
                    <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                    <span>{copy.stopVoiceLabel}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Subtle playback fallback notice */}
            {playbackNotice && (
              <div
                role="status"
                className="flex items-center justify-between gap-2 rounded-xl border border-[#E7E5E0] bg-white px-3.5 py-2 text-xs text-[#5A6070]"
              >
                <span>{playbackNotice}</span>
                <button
                  type="button"
                  onClick={() => setPlaybackNotice(null)}
                  aria-label="Dismiss playback notice"
                  className="flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg text-[#646A7A] hover:text-[#1A1D26]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            )}

            {/* Horizontally Scrollable Situational Starter Chips (shown when quiet/empty or toggled) */}
            {shouldDisplayStarterChips && (
              <div className="relative -mx-3 lg:hidden">
                <div
                  data-testid="mentor-starter-chips"
                  className="flex gap-2 overflow-x-auto px-3 pr-8 pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                >
                  {copy.quickChips.map((chip, idx) => (
                    <button
                      key={idx}
                      type="button"
                      disabled={isProcessing}
                      onClick={() => void sendToMentor(chip.prompt)}
                      className="min-h-[40px] shrink-0 rounded-xl border border-[#E3DFD7] bg-white px-3.5 py-2 text-xs font-medium text-[#2E3442] transition-colors hover:border-[#4355D6]/50 hover:bg-[#F3F5FE] whitespace-nowrap disabled:opacity-50"
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-[#F8F7F4] to-transparent"
                />
              </div>
            )}
          </div>

          {/* Concept C Rising Voice Sheet (mobile active Listening / Transcribing) */}
          <MentorVoiceSheet
            open={isVoiceSheetOpen}
            voice={voice}
            foldState={calmFoldState}
            copy={copy}
            onStopAndSend={handleStopListening}
            onCancel={handleCancelListening}
            onSwitchToTyping={focusTextFallback}
          />

          {/* Unified Voice + Text Bottom Dock (hidden on mobile while Rising Voice Sheet is elevated) */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendToMentor(inputText);
            }}
            data-testid="mentor-composer-dock"
            className={`${
              isVoiceSheetOpen ? 'hidden lg:flex' : 'flex'
            } shrink-0 items-center gap-2 border-t border-[#E7E5E0] bg-white px-3 py-2.5 md:rounded-b-3xl md:px-5 md:py-3.5`}
          >
            {/* Subtle Ideas chip button on mobile once conversation has started */}
            {state.messages.length > 1 && (
              <button
                type="button"
                aria-label={copy.promptsToggleLabel}
                aria-expanded={showMobilePrompts}
                onClick={() => setShowMobilePrompts((prev) => !prev)}
                className={`flex min-h-[48px] min-w-[44px] shrink-0 items-center justify-center rounded-2xl border transition-colors lg:hidden ${
                  showMobilePrompts
                    ? 'border-[#C9D1F5] bg-[#F3F5FE] text-[#4355D6]'
                    : 'border-[#E7E5E0] bg-[#FAF9F6] text-[#5A6070]'
                }`}
              >
                <Lightbulb className="h-[18px] w-[18px]" aria-hidden="true" />
              </button>
            )}

            <label htmlFor="mentor-chat-input" className="sr-only">
              Type a message to PACE
            </label>
            <input
              ref={chatInputRef}
              id="mentor-chat-input"
              type="text"
              value={inputText}
              onFocus={() => {
                if (voice.status === 'listening') {
                  handleTypingInteraction();
                }
              }}
              onChange={(e) => {
                handleTypingInteraction();
                setInputText(e.target.value);
              }}
              placeholder={copy.inputPlaceholder}
              className="min-h-[48px] min-w-0 flex-1 rounded-2xl border border-[#DDDAD2] bg-[#FAF9F6] px-4 text-[15px] text-[#1A1D26] placeholder:text-[#7E8494] focus:border-[#4355D6] focus:bg-white focus:outline-none"
            />

            {hasTypedText ? (
              <button
                type="submit"
                disabled={isProcessing}
                aria-label="Send message to PACE"
                data-testid="mentor-send-btn"
                className="flex min-h-[48px] min-w-[48px] shrink-0 items-center justify-center rounded-2xl bg-[#1E2554] px-3.5 text-white transition-colors hover:bg-[#2C3570] disabled:opacity-40"
              >
                <Send className="h-[18px] w-[18px]" aria-hidden="true" />
              </button>
            ) : (
              <>
                {/* Mobile primary thumb-zone Speak button */}
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={() => startListeningSession()}
                  aria-label={`${copy.speakLabel} to PACE`}
                  data-testid="mentor-speak-btn"
                  className="inline-flex min-h-[48px] shrink-0 items-center justify-center gap-1.5 rounded-2xl bg-[#4355D6] px-4 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#3746BC] active:scale-[0.98] disabled:opacity-40 whitespace-nowrap lg:hidden"
                >
                  <Mic className="h-[18px] w-[18px]" aria-hidden="true" />
                  <span>{copy.speakLabel}</span>
                </button>
                {/* Desktop calm Send button (avoids competing with right-hand Companion Speak CTA) */}
                <button
                  type="submit"
                  disabled
                  aria-label="Send message to PACE"
                  className="hidden min-h-[48px] min-w-[48px] shrink-0 items-center justify-center rounded-2xl bg-[#1E2554] px-3.5 text-white opacity-35 lg:flex"
                >
                  <Send className="h-[18px] w-[18px]" aria-hidden="true" />
                </button>
              </>
            )}
          </form>
        </section>

        {/* Desktop Companion Panel (seamless Fold stage + thumb-free desktop voice controls & quick starters) */}
        <aside className="hidden space-y-5 lg:col-span-4 lg:block">
          <div
            data-testid="desktop-companion-stage"
            data-voice-state={voice.status}
            className="flex flex-col items-center rounded-3xl border border-[#EDE5DC] bg-[#FEF6F3] p-6 text-center"
          >
            <Fold
              state={calmFoldState}
              size="lg"
              variant="seamless"
              testId="mentor-desktop-fold"
            />

            <p
              aria-live="polite"
              data-testid="voice-state-heading"
              className="mt-3 font-display text-base font-semibold text-[#1E2554]"
            >
              {presenceStatus}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-[#5A6070]">
              {voice.status === 'listening'
                ? voice.activeCaptureEngine === 'recorder'
                  ? copy.listeningHintRecorder
                  : copy.listeningHintLive
                : 'Code-switch freely between Hindi, Hinglish, and English.'}
            </p>

            {/* Desktop Listening Controls */}
            {voice.status === 'listening' ? (
              <div className="mt-4 w-full space-y-3">
                <div
                  aria-live="polite"
                  className="min-h-[52px] rounded-2xl border border-[#EAE1D8] bg-white px-3.5 py-2.5 text-left text-xs leading-relaxed text-[#1A1D26]"
                >
                  {voice.liveTranscript ? (
                    <span>{voice.liveTranscript}</span>
                  ) : (
                    <span className="text-[#7E8494]">
                      {voice.activeCaptureEngine === 'recorder'
                        ? copy.recordingAudio
                        : copy.waitingForVoice}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleStopListening}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#B83B4B] px-3 py-2 text-xs font-semibold text-white hover:bg-[#A13140]"
                  >
                    <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                    <span>{copy.stopAndSendLabel}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCancelListening}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-[#DDD4CA] bg-white px-3.5 py-2 text-xs font-medium text-[#454B59] hover:bg-[#F8F7F4]"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{copy.cancelLabel}</span>
                  </button>
                </div>
              </div>
            ) : voice.status === 'speaking' ? (
              <div className="mt-4 flex w-full items-center gap-2">
                <button
                  type="button"
                  onClick={handlePauseOrResumeSpeech}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#DDD4CA] bg-white px-3 py-2 text-xs font-semibold text-[#1E2554] hover:bg-[#FAF9F6]"
                >
                  {voice.isSpeechPaused ? (
                    <>
                      <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                      <span>{copy.resumeLabel}</span>
                    </>
                  ) : (
                    <>
                      <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{copy.pauseLabel}</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleStopSpeech}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#1E2554] px-3 py-2 text-xs font-semibold text-white hover:bg-[#2C3570]"
                >
                  <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                  <span>{copy.stopVoiceLabel}</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => startListeningSession()}
                className="mt-4 inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-[#4355D6] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#3746BC] disabled:opacity-40"
              >
                <Mic className="h-4 w-4" aria-hidden="true" />
                <span>{copy.speakLabel}</span>
              </button>
            )}
          </div>

          {/* Desktop Quick Starters */}
          <div className="rounded-3xl border border-[#E7E5E0] bg-white p-5">
            <h2 className="font-display text-sm font-semibold text-[#1E2554]">
              Quick starters
            </h2>
            <div className="mt-3 space-y-2">
              {copy.quickChips.map((chip, idx) => (
                <button
                  key={idx}
                  type="button"
                  disabled={isProcessing}
                  onClick={() => void sendToMentor(chip.prompt)}
                  className="min-h-[44px] w-full rounded-xl border border-[#EFECE6] bg-[#FAF9F6] px-3.5 py-2.5 text-left text-xs leading-relaxed text-[#383E4C] transition-colors hover:border-[#4355D6]/40 hover:bg-[#F3F5FE] disabled:opacity-50"
                >
                  {chip.prompt}
                </button>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
