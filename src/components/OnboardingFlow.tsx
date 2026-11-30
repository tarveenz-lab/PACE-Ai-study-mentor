import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, RefreshCw, Send, Volume2, VolumeX, X } from 'lucide-react';
import { addDays, buildFallbackStarterPlan, formatLocalDate } from '../domain/paceEngine';
import { generateStarterPlan, sendMentorChat } from '../services/paceApi';
import {
  cancelActiveVoiceCapture,
  speakMentorReply,
  startVoiceCapture,
  stopSpeaking,
  type VoiceSessionController,
} from '../services/voiceService';
import type {
  LanguageMode,
  OnboardingDraft,
  StudentProfile,
  StudyTask,
  Subject,
  SuggestedCommitment,
  VoicePreferences,
} from '../types/pace';
import { VoiceOrb, type VoiceOrbState } from './VoiceOrb';

interface OnboardingFlowProps {
  language: LanguageMode;
  voicePrefs: VoicePreferences;
  onChangeLanguage: (lang: LanguageMode) => void;
  onToggleAutoSpeak: (enabled: boolean) => void;
  onCompleteOnboarding: (
    profile: StudentProfile,
    starterTasks: StudyTask[],
    mentorSummary: string,
    firstTaskCommitment?: SuggestedCommitment,
    checkInStyle?: string,
  ) => void;
  onLoadGuidedDemo: () => void;
}

interface ChatTurn {
  id: string;
  role: 'mentor' | 'student';
  text: string;
}

const WELCOME_COPY: Record<LanguageMode, string> = {
  hinglish:
    'Namaste! Main PACE hoon — tumhara personal NEET study mentor. Koi lamba form nahi bharna. Bas aaram se batao: tumhara naam kya hai, abhi preparation kis stage par hai (Class 11, 12 ya dropper), aur roz realistically kitne ghante self-study nikal paate hain?',
  english:
    'Hi, I am PACE — your personal NEET UG study mentor. No long forms here. Just tell me naturally: what is your name, what stage of preparation are you in, and how many realistic self-study hours can you manage daily?',
  hindi:
    'नमस्ते! मैं PACE हूँ — आपका पर्सनल NEET स्टडी मेंटर। कोई लंबा फॉर्म नहीं भरना है। बस आराम से बताइए: आपका नाम क्या है, अभी आपकी तैयारी किस स्टेज पर है, और रोज़ सच में कितने घंटे सेल्फ-स्टडी हो पाती है?',
};

const QUICK_STARTERS: Record<LanguageMode, string[]> = {
  hinglish: [
    'Mera naam Riya hai, Class 12 + online coaching, roz 4-5 hrs self-study, Physics weak hai aur backlog ban gaya hai.',
    'Dropper hoon, naam Kabir, 7 hrs mil jaate hain par evening mein phone distraction aur revision miss ho jaata hai.',
  ],
  english: [
    'I am Riya, Class 12 with online coaching. I get 4–5 self-study hours daily, struggle with Physics numericals and backlogs.',
    'I am Kabir, a NEET dropper with 7 hours daily, mostly struggling with consistency and skipping revision.',
  ],
  hindi: [
    'मेरा नाम रिया है, क्लास 12 और ऑनलाइन कोचिंग है, रोज़ 4-5 घंटे मिलते हैं और फिजिक्स में बैकलॉग हो गया है।',
    'मैं कबीर हूँ, NEET ड्रॉपर हूँ, रोज़ 7 घंटे पढ़ सकता हूँ लेकिन ध्यान भटक जाता है और रिवीजन छूट जाता है।',
  ],
};

export const OnboardingFlow: React.FC<OnboardingFlowProps> = ({
  language,
  voicePrefs,
  onChangeLanguage,
  onToggleAutoSpeak,
  onCompleteOnboarding,
  onLoadGuidedDemo,
}) => {
  const [turns, setTurns] = useState<ChatTurn[]>([
    { id: 'intro-1', role: 'mentor', text: WELCOME_COPY[language] },
  ]);
  const [draft, setDraft] = useState<OnboardingDraft>({
    name: '',
    exam: 'NEET UG',
    examDate: '2027-05-02',
    prepLevel: '',
    dailyHours: 5,
    studyRoutine: '',
    weakSubjects: ['Physics'],
    biggestStruggle: '',
    checkInStyle: 'Balanced (Morning + Evening check-ins)',
    language,
  });
  const [hoursInput, setHoursInput] = useState('5');

  const [inputText, setInputText] = useState('');
  const [orbState, setOrbState] = useState<VoiceOrbState>('idle');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [planError, setPlanError] = useState<string | null>(null);
  const [autoSpeak, setAutoSpeak] = useState(voicePrefs.autoSpeak);
  const [readyToConfirm, setReadyToConfirm] = useState(false);
  const [generatingPlan, setGeneratingPlan] = useState(false);

  const voiceControllerRef = useRef<VoiceSessionController | null>(null);
  const threadContainerRef = useRef<HTMLDivElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const autoSpeakRef = useRef(autoSpeak);
  const lastTapRef = useRef(0);

  useEffect(() => {
    autoSpeakRef.current = autoSpeak;
  }, [autoSpeak]);

  useEffect(() => {
    const container = threadContainerRef.current;
    if (container && turns.length > 1) {
      container.scrollTop = container.scrollHeight;
    }
  }, [turns.length]);

  useEffect(() => {
    return () => {
      voiceControllerRef.current?.cancel();
      voiceControllerRef.current = null;
      cancelActiveVoiceCapture();
      stopSpeaking();
    };
  }, []);

  const handleLanguageSwitch = (nextLang: LanguageMode) => {
    onChangeLanguage(nextLang);
    setDraft((prev) => ({ ...prev, language: nextLang }));
    if (turns.length === 1 && turns[0].id === 'intro-1') {
      setTurns([{ id: 'intro-1', role: 'mentor', text: WELCOME_COPY[nextLang] }]);
    }
  };

  const submitMessage = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || orbState === 'thinking' || orbState === 'transcribing' || orbState === 'processing') {
      return;
    }

    voiceControllerRef.current?.cancel();
    voiceControllerRef.current = null;
    stopSpeaking();
    setApiError(null);
    setVoiceError(null);
    setInputText('');

    const priorHistory = turns.map((t) => ({ role: t.role, text: t.text }));
    const studentTurn: ChatTurn = {
      id: `st-${Date.now()}`,
      role: 'student',
      text: trimmed,
    };
    setTurns((prev) => [...prev, studentTurn]);
    setOrbState('thinking');

    try {
      const result = await sendMentorChat({
        userMessage: trimmed,
        language,
        profile: { ...draft, onboarded: false },
        todayDate: formatLocalDate(new Date()),
        todayTasks: [],
        backlogTasks: [],
        weakTopics: [],
        recentMocks: [],
        history: priorHistory,
        isOnboarding: true,
        onboardingDraft: draft,
      });

      // Merge any extracted profile fields naturally
      if (result.extractedOnboarding) {
        const ext = result.extractedOnboarding;
        if (typeof ext.dailyHours === 'number' && ext.dailyHours >= 1 && ext.dailyHours <= 14) {
          setHoursInput(String(ext.dailyHours));
        }
        setDraft((prev) => {
          const validSubjects: Subject[] = ['Physics', 'Chemistry', 'Biology'];
          const extractedWeak = Array.isArray(ext.weakSubjects)
            ? (ext.weakSubjects.filter((s): s is Subject =>
                validSubjects.includes(s as Subject),
              ) as Subject[])
            : [];
          return {
            ...prev,
            name: ext.name?.trim() || prev.name,
            exam: ext.exam?.trim() || prev.exam,
            prepLevel: ext.prepLevel?.trim() || prev.prepLevel,
            dailyHours:
              typeof ext.dailyHours === 'number' && ext.dailyHours >= 1 && ext.dailyHours <= 14
                ? ext.dailyHours
                : prev.dailyHours,
            studyRoutine: ext.studyRoutine?.trim() || prev.studyRoutine,
            weakSubjects: extractedWeak.length > 0 ? extractedWeak : prev.weakSubjects,
            biggestStruggle: ext.biggestStruggle?.trim() || prev.biggestStruggle,
            checkInStyle: ext.checkInStyle?.trim() || prev.checkInStyle,
            language,
          };
        });
      }

      if (result.readyToGeneratePlan) {
        setReadyToConfirm(true);
      }

      const mentorTurn: ChatTurn = {
        id: `mt-${Date.now()}`,
        role: 'mentor',
        text: result.reply,
      };
      setTurns((prev) => [...prev, mentorTurn]);

      if (autoSpeakRef.current) {
        await speakMentorReply(result.reply, language, voicePrefs, {
          onStart: () => setOrbState('speaking'),
          onEnd: () => setOrbState('idle'),
          onError: (_kind, msg) => {
            setVoiceError(msg);
            setOrbState('idle');
          },
        });
      } else {
        setOrbState('idle');
      }
    } catch (err) {
      setOrbState('error');
      setApiError(
        err instanceof Error ? err.message : 'Could not reach PACE right now.',
      );
    }
  };

  const handleCancelVoice = () => {
    voiceControllerRef.current?.cancel();
    voiceControllerRef.current = null;
    setOrbState('idle');
  };

  const handleVoicePress = () => {
    const now = Date.now();
    if (orbState === 'thinking' || orbState === 'transcribing' || orbState === 'processing') {
      return;
    }
    if (orbState === 'speaking') {
      stopSpeaking();
      setOrbState('idle');
      return;
    }
    if (orbState === 'listening') {
      if (now - lastTapRef.current < 350) return;
      voiceControllerRef.current?.stop();
      return;
    }
    if (now - lastTapRef.current < 350) return;
    lastTapRef.current = now;

    setVoiceError(null);
    setApiError(null);
    setOrbState('listening');
    voiceControllerRef.current = startVoiceCapture({
      language,
      onInterimTranscript: (text) => setInputText(text),
      onTranscribingStart: () => setOrbState('transcribing'),
      onFinalTranscript: (text) => {
        voiceControllerRef.current = null;
        setInputText(text);
        void submitMessage(text);
      },
      onError: (_kind, msg) => {
        voiceControllerRef.current = null;
        setVoiceError(msg);
        setOrbState('error');
      },
      onStop: () => {
        voiceControllerRef.current = null;
        setOrbState((prev) => (prev === 'listening' ? 'idle' : prev));
      },
    });
  };

  const toggleWeakSubject = (subject: Subject) => {
    setDraft((prev) => {
      const exists = prev.weakSubjects.includes(subject);
      return {
        ...prev,
        weakSubjects: exists
          ? prev.weakSubjects.filter((s) => s !== subject)
          : [...prev.weakSubjects, subject],
      };
    });
  };

  const buildFinalProfile = (): StudentProfile => ({
    name: draft.name.trim(),
    exam: draft.exam.trim() || 'NEET UG',
    examDate: draft.examDate || '2027-05-02',
    prepLevel: draft.prepLevel.trim() || 'Self-study + Online Coaching',
    dailyHours: Number(draft.dailyHours) || 5,
    studyRoutine: draft.studyRoutine.trim() || 'Evening focused self-study',
    weakSubjects: draft.weakSubjects.length > 0 ? draft.weakSubjects : ['Physics'],
    biggestStruggle: draft.biggestStruggle.trim() || 'Staying consistent and managing revision',
    language,
    onboarded: true,
  });

  const handleUseFallbackStarterPlan = () => {
    if (!draft.name.trim()) {
      setValidationError('Please enter your first name above before continuing.');
      nameInputRef.current?.focus();
      return;
    }
    const finalProfile = buildFinalProfile();
    const todayStr = formatLocalDate(new Date());
    const fallback = buildFallbackStarterPlan(finalProfile, todayStr);
    setValidationError(null);
    setPlanError(null);
    onCompleteOnboarding(
      finalProfile,
      fallback.tasks,
      fallback.mentorSummary,
      fallback.firstCommitment,
      draft.checkInStyle,
    );
  };

  const handleConfirmAndGenerate = async () => {
    if (!draft.name.trim()) {
      setValidationError('Tell PACE your name (or fill it in above) before creating your starter plan.');
      setPlanError(null);
      nameInputRef.current?.focus();
      return;
    }

    setGeneratingPlan(true);
    setValidationError(null);
    setPlanError(null);
    setApiError(null);
    stopSpeaking();

    const finalProfile = buildFinalProfile();
    const todayStr = formatLocalDate(new Date());

    try {
      const planRes = await generateStarterPlan({
        profile: finalProfile,
        startDate: todayStr,
        language,
      });

      const starterTasks: StudyTask[] = (planRes.tasks ?? []).map((t, index) => ({
        id: `starter-${Date.now()}-${index}`,
        date: addDays(todayStr, Math.max(0, Math.min(2, Number(t.dayOffset) || 0))),
        title: t.title,
        subject: (['Physics', 'Chemistry', 'Biology'].includes(t.subject)
          ? t.subject
          : 'Physics') as Subject,
        type: (['learn', 'practice', 'revision', 'mock_review'].includes(t.type)
          ? t.type
          : 'practice') as StudyTask['type'],
        priority: (['high', 'medium', 'low'].includes(t.priority)
          ? t.priority
          : 'high') as StudyTask['priority'],
        durationMin: Math.min(90, Math.max(20, Number(t.durationMin) || 35)),
        status: 'pending',
        scheduledSlot: t.scheduledSlot,
        notes: t.notes,
        isCommitted: index === 0,
      }));

      if (starterTasks.length === 0) {
        throw new Error('PACE could not assemble your starter tasks. Try retrying or use the starter plan below.');
      }

      const first = starterTasks[0];
      const firstCommitment: SuggestedCommitment | undefined = first
        ? {
            title: first.title,
            subject: first.subject,
            durationMin: first.durationMin,
            taskType: first.type,
            startsInLabel: 'Start right now',
          }
        : undefined;

      onCompleteOnboarding(
        finalProfile,
        starterTasks,
        planRes.mentorSummary ||
          `Great ${finalProfile.name}, your realistic 3-day starter plan is ready. Let's start with just one manageable task today.`,
        firstCommitment,
        draft.checkInStyle,
      );
    } catch (err) {
      setPlanError(
        err instanceof Error
          ? err.message
          : 'Could not generate your AI starter plan right now.',
      );
      setGeneratingPlan(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F7F4] text-[#1A1D26]">
      <header className="border-b border-[#E7E5E0] bg-[#F8F7F4]/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <span className="font-display text-xl font-bold tracking-tight text-[#1E2554] whitespace-nowrap shrink-0">
            PACE
          </span>

          <div
            role="group"
            aria-label="Choose conversation language"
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
                onClick={() => handleLanguageSwitch(opt.id)}
                className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  language === opt.id
                    ? 'bg-white text-[#1E2554] shadow-xs'
                    : 'text-[#5A6070] hover:text-[#1A1D26]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onLoadGuidedDemo}
            className="text-xs font-medium text-[#4355D6] hover:text-[#3746BC] underline-offset-4 hover:underline whitespace-nowrap shrink-0"
          >
            Open NEET demo
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-5 sm:px-6 lg:py-6">
        <div className="mb-5 max-w-2xl">
          <p className="text-xs font-semibold text-[#4355D6]">
            Your preparation. Your pace. Your language.
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#1E2554] sm:text-3xl">
            Let’s build a study rhythm you can actually keep.
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-[#5A6070]">
            Speak or type naturally in Hinglish, English, or Hindi. PACE listens first, confirms what matters, and starts you with a realistic 3-day plan — not a 14-hour timetable.
          </p>
        </div>

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          {/* Left: Voice-first conversational onboarding */}
          <section
            aria-label="Onboarding conversation with PACE"
            className="rounded-3xl border border-[#E7E5E0] bg-white p-5 sm:p-6 lg:col-span-7"
          >
            <div className="flex items-center justify-between border-b border-[#EFECE6] pb-4">
              <div>
                <h2 className="font-display text-base font-semibold text-[#1A1D26]">
                  Meet PACE
                </h2>
                <p className="text-xs text-[#646A7A]">
                  Voice-first setup · Switch language anytime
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const next = !autoSpeak;
                  setAutoSpeak(next);
                  onToggleAutoSpeak(next);
                  if (!next) stopSpeaking();
                }}
                aria-label={autoSpeak ? 'Mute PACE spoken replies' : 'Enable PACE spoken replies'}
                className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#E7E5E0] px-3 py-1.5 text-xs font-medium text-[#454B59] hover:bg-[#F8F7F4]"
              >
                {autoSpeak ? (
                  <>
                    <Volume2 className="h-4 w-4 shrink-0 text-[#4355D6]" aria-hidden="true" />
                    <span>Voice on</span>
                  </>
                ) : (
                  <>
                    <VolumeX className="h-4 w-4 shrink-0 text-[#646A7A]" aria-hidden="true" />
                    <span>Voice off</span>
                  </>
                )}
              </button>
            </div>

            <div ref={threadContainerRef} className="mt-4 max-h-[340px] space-y-4 overflow-y-auto pr-1">
              {turns.map((turn) => (
                <div
                  key={turn.id}
                  className={`flex ${turn.role === 'student' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                      turn.role === 'student'
                        ? 'bg-[#4355D6] text-white'
                        : 'bg-[#F4F3EF] text-[#1A1D26]'
                    }`}
                  >
                    {turn.text}
                  </div>
                </div>
              ))}
              {orbState === 'thinking' && (
                <div className="flex justify-start">
                  <div className="rounded-2xl bg-[#F4F3EF] px-4 py-3 text-sm text-[#5A6070]">
                    PACE is listening and thinking…
                  </div>
                </div>
              )}
            </div>

            {/* Quick natural response examples on turn 1 */}
            {turns.length <= 2 && (
              <div className="mt-4 border-t border-[#EFECE6] pt-4">
                <p className="text-xs font-medium text-[#646A7A]">
                  Or try speaking / tapping an example:
                </p>
                <div className="mt-2 flex flex-col gap-2">
                  {QUICK_STARTERS[language].map((sample, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => void submitMessage(sample)}
                      className="rounded-xl border border-[#E7E5E0] bg-[#FAF9F6] px-3.5 py-2.5 text-left text-xs leading-relaxed text-[#383E4C] transition-colors hover:border-[#4355D6]/40 hover:bg-[#EEF0FD]/50"
                    >
                      “{sample}”
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Voice Orb + Text Fallback */}
            <div className="mt-6 flex flex-col items-center border-t border-[#EFECE6] pt-6">
              <VoiceOrb
                state={orbState}
                onPress={handleVoicePress}
                size="md"
              />
              <p className="mt-2.5 text-xs font-medium text-[#5A6070]">
                {orbState === 'listening'
                  ? 'Listening… tap square when done'
                  : orbState === 'transcribing'
                    ? 'Transcribing your voice…'
                    : orbState === 'speaking'
                      ? 'PACE is speaking… tap to stop'
                      : orbState === 'error'
                        ? 'Tap microphone to try again, or type below'
                        : 'Tap microphone to tell PACE about your prep'}
              </p>

              {orbState === 'listening' && (
                <button
                  type="button"
                  onClick={handleCancelVoice}
                  aria-label="Cancel voice recording"
                  className="mt-2 inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#DDDAD2] bg-white px-3 py-1 text-xs font-medium text-[#454B59] hover:bg-[#F8F7F4]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Cancel</span>
                </button>
              )}

              {voiceError && (
                <p role="alert" className="mt-2 text-center text-xs text-[#9E2837]">
                  {voiceError}
                </p>
              )}
              {apiError && (
                <p role="alert" className="mt-2 text-center text-xs text-[#9E2837]">
                  {apiError}
                </p>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void submitMessage(inputText);
                }}
                className="mt-4 flex w-full items-center gap-2"
              >
                <label htmlFor="onboarding-input" className="sr-only">
                  Reply to PACE in Hinglish, English, or Hindi
                </label>
                <input
                  id="onboarding-input"
                  type="text"
                  value={inputText}
                  onChange={(e) => {
                    if (orbState === 'listening') handleCancelVoice();
                    if (orbState === 'speaking') {
                      stopSpeaking();
                      setOrbState('idle');
                    }
                    setInputText(e.target.value);
                  }}
                  placeholder={
                    language === 'hindi'
                      ? 'या यहाँ टाइप करें…'
                      : 'Or type naturally here…'
                  }
                  className="min-h-[44px] flex-1 rounded-xl border border-[#DDDAD2] bg-[#FAF9F6] px-3.5 text-sm text-[#1A1D26] placeholder:text-[#7E8494] focus:border-[#4355D6] focus:bg-white focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!inputText.trim() || orbState === 'thinking' || orbState === 'transcribing'}
                  aria-label="Send message to PACE"
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-[#1E2554] text-white transition-colors hover:bg-[#2C3570] disabled:opacity-40"
                >
                  <Send className="h-4 w-4" aria-hidden="true" />
                </button>
              </form>
            </div>
          </section>

          {/* Right: Live Profile Confirmation Card */}
          <aside
            aria-label="Confirm your preparation context"
            className="rounded-3xl border border-[#E7E5E0] bg-white p-5 sm:p-6 lg:col-span-5"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-[#1A1D26]">
                What PACE remembers
              </h2>
              <span className="text-xs text-[#646A7A]">
                {readyToConfirm ? 'Ready to confirm' : 'Updates as we talk'}
              </span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[#646A7A]">
              You can talk to fill this in or edit any detail directly before PACE creates your 3-day starter plan.
            </p>

            <div className="mt-4 space-y-3">
              <div>
                <label htmlFor="onb-name" className="block text-xs font-medium text-[#454B59]">
                  Your first name
                </label>
                <input
                  ref={nameInputRef}
                  id="onb-name"
                  type="text"
                  value={draft.name}
                  onChange={(e) => {
                    const val = e.target.value;
                    setDraft((p) => ({ ...p, name: val }));
                    if (val.trim()) setValidationError(null);
                  }}
                  placeholder="e.g., Riya or Aarav"
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-[#E2DFD7] bg-[#FAF9F6] px-3 text-sm focus:border-[#4355D6] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="onb-exam" className="block text-xs font-medium text-[#454B59]">
                    Target exam
                  </label>
                  <input
                    id="onb-exam"
                    type="text"
                    value={draft.exam}
                    onChange={(e) => setDraft((p) => ({ ...p, exam: e.target.value }))}
                    className="mt-1.5 min-h-[42px] w-full rounded-xl border border-[#E2DFD7] bg-[#FAF9F6] px-3 text-sm focus:border-[#4355D6] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="onb-hours" className="block text-xs font-medium text-[#454B59]">
                    Daily self-study (hrs)
                  </label>
                  <input
                    id="onb-hours"
                    type="number"
                    min={1}
                    max={14}
                    step={0.5}
                    value={hoursInput}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setHoursInput(raw);
                      const num = Number(raw);
                      if (raw !== '' && Number.isFinite(num) && num >= 1 && num <= 14) {
                        setDraft((p) => ({ ...p, dailyHours: num }));
                      }
                    }}
                    onBlur={() => {
                      const num = Number(hoursInput);
                      const clamped =
                        hoursInput !== '' && Number.isFinite(num)
                          ? Math.min(14, Math.max(1, num))
                          : draft.dailyHours;
                      setDraft((p) => ({ ...p, dailyHours: clamped }));
                      setHoursInput(String(clamped));
                    }}
                    className="mt-1.5 min-h-[42px] w-full rounded-xl border border-[#E2DFD7] bg-[#FAF9F6] px-3 text-sm tabular-nums focus:border-[#4355D6] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="onb-level" className="block text-xs font-medium text-[#454B59]">
                  Current stage & routine
                </label>
                <input
                  id="onb-level"
                  type="text"
                  value={draft.prepLevel}
                  onChange={(e) => setDraft((p) => ({ ...p, prepLevel: e.target.value }))}
                  placeholder="e.g., Class 12 + Online Coaching, evenings free"
                  className="mt-1.5 min-h-[42px] w-full rounded-xl border border-[#E2DFD7] bg-[#FAF9F6] px-3 text-sm focus:border-[#4355D6] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <span className="block text-xs font-medium text-[#454B59]">
                  Subjects needing extra support
                </span>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {(['Physics', 'Chemistry', 'Biology'] as Subject[]).map((subj) => {
                    const active = draft.weakSubjects.includes(subj);
                    return (
                      <button
                        key={subj}
                        type="button"
                        onClick={() => toggleWeakSubject(subj)}
                        aria-pressed={active}
                        className={`min-h-[40px] rounded-xl border px-3 text-xs font-medium transition-colors ${
                          active
                            ? 'border-[#4355D6] bg-[#EEF0FD] text-[#1E2554]'
                            : 'border-[#E2DFD7] bg-[#FAF9F6] text-[#5A6070] hover:bg-white'
                        }`}
                      >
                        {subj}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label htmlFor="onb-struggle" className="block text-xs font-medium text-[#454B59]">
                  Biggest struggle right now
                </label>
                <input
                  id="onb-struggle"
                  type="text"
                  value={draft.biggestStruggle}
                  onChange={(e) => setDraft((p) => ({ ...p, biggestStruggle: e.target.value }))}
                  placeholder="e.g., Physics backlog, phone distraction, missed revision"
                  className="mt-1.5 min-h-[42px] w-full rounded-xl border border-[#E2DFD7] bg-[#FAF9F6] px-3 text-sm focus:border-[#4355D6] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="onb-checkin" className="block text-xs font-medium text-[#454B59]">
                  Check-in preference
                </label>
                <select
                  id="onb-checkin"
                  value={draft.checkInStyle}
                  onChange={(e) => setDraft((p) => ({ ...p, checkInStyle: e.target.value }))}
                  className="mt-1.5 min-h-[42px] w-full rounded-xl border border-[#E2DFD7] bg-[#FAF9F6] px-3 text-sm focus:border-[#4355D6] focus:bg-white focus:outline-none"
                >
                  <option value="Balanced (Morning + Evening check-ins)">
                    Balanced (Morning + Evening check-ins)
                  </option>
                  <option value="Active accountability (Morning, Mid-day, Evening)">
                    Active accountability (Morning, Mid-day, Evening)
                  </option>
                  <option value="Light (Only when I open PACE)">
                    Light (Only when I open PACE)
                  </option>
                </select>
              </div>
            </div>

            {validationError && (
              <p
                role="alert"
                className="mt-4 rounded-xl border border-[#F2CDD2] bg-[#FDF2F4] px-3.5 py-2.5 text-xs font-medium text-[#9E2837]"
              >
                {validationError}
              </p>
            )}

            {planError && (
              <div
                role="alert"
                className="mt-4 rounded-2xl border border-[#F2CDD2] bg-[#FDF2F4] p-3.5 text-xs text-[#9E2837]"
              >
                <p className="font-medium">{planError}</p>
                <p className="mt-1 text-[#646A7A]">
                  You can retry AI generation or continue immediately with a realistic 3-day starter plan tailored to your profile.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleConfirmAndGenerate()}
                    disabled={generatingPlan}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#DDDAD2] bg-white px-3 text-xs font-semibold text-[#1E2554] hover:bg-[#F8F7F4]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Retry AI plan</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleUseFallbackStarterPlan}
                    disabled={generatingPlan}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#1E2554] px-3.5 text-xs font-semibold text-white hover:bg-[#2C3570]"
                  >
                    <span>Continue with starter plan</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleConfirmAndGenerate()}
              disabled={generatingPlan}
              className="mt-5 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#4355D6] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#3746BC] disabled:opacity-60"
            >
              {generatingPlan ? (
                <span>Building your 3-day starter plan…</span>
              ) : (
                <>
                  <Check className="h-4 w-4" aria-hidden="true" />
                  <span>Confirm & build 3-day starter plan</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </>
              )}
            </button>
          </aside>
        </div>
      </main>
    </div>
  );
};
