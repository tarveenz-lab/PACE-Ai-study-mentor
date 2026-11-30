import type {
  LanguageMode,
  StudyTask,
  SuggestedCommitment,
} from '../types/pace';
import type { FoldState } from './foldStates';
import type {
  VoiceInteractionState,
  VoiceProcessingPhase,
} from './voiceStateMachine';

export interface MentorLocalizedCopy {
  readyStatus: string;
  listeningStatus: string;
  transcribingStatus: string;
  thinkingStatus: string;
  preparingAudioStatus: string;
  speakingStatus: string;
  pausedSpeechStatus: string;
  restingStatus: string;
  encouragingStatus: string;
  errorStatus: string;
  inputPlaceholder: string;
  speakLabel: string;
  sendLabel: string;
  stopAndSendLabel: string;
  cancelLabel: string;
  typeInsteadLabel: string;
  pauseLabel: string;
  resumeLabel: string;
  stopVoiceLabel: string;
  listenLabel: string;
  stopLabel: string;
  voiceOnLabel: string;
  mutedLabel: string;
  moreOptionsLabel: string;
  replanMenuLabel: string;
  startSessionMenuLabel: string;
  speechModeTitle: string;
  liveSpeechLabel: string;
  recordTranscribeLabel: string;
  commitAddLabel: (durationMin: number) => string;
  commitUpdateLabel: (durationMin: number) => string;
  committedLabel: string;
  startSessionLabel: (durationMin: number) => string;
  replanPromptLabel: string;
  reviewTranscriptHeading: string;
  confirmAndSendLabel: string;
  discardLabel: string;
  listeningHintLive: string;
  listeningHintRecorder: string;
  waitingForVoice: string;
  recordingAudio: string;
  thinkingInline: string;
  transcribingInline: string;
  emptyHeading: string;
  emptySubtext: string;
  promptsToggleLabel: string;
  quickChips: { label: string; prompt: string }[];
}

export const MENTOR_UI_COPY: Record<LanguageMode, MentorLocalizedCopy> = {
  hinglish: {
    readyStatus: 'Jab ready ho, baat karo',
    listeningStatus: 'Sun raha hoon…',
    transcribingStatus: 'Samajh raha hoon…',
    thinkingStatus: 'Soch raha hoon…',
    preparingAudioStatus: 'Awaz ready ho rahi hai…',
    speakingStatus: 'PACE bol raha hai',
    pausedSpeechStatus: 'Awaz ruki hai',
    restingStatus: 'Session chal raha hai · shaant',
    encouragingStatus: 'Badiya step!',
    errorStatus: 'Voice ruki hai',
    inputPlaceholder: 'Bolo ya yahan likho…',
    speakLabel: 'Speak',
    sendLabel: 'Send',
    stopAndSendLabel: 'Stop & send',
    cancelLabel: 'Cancel',
    typeInsteadLabel: 'Type instead',
    pauseLabel: 'Pause',
    resumeLabel: 'Resume',
    stopVoiceLabel: 'Stop',
    listenLabel: 'Listen',
    stopLabel: 'Stop',
    voiceOnLabel: 'Voice on',
    mutedLabel: 'Muted',
    moreOptionsLabel: 'More mentor options',
    replanMenuLabel: 'Replan today & backlog',
    startSessionMenuLabel: 'Start open study session',
    speechModeTitle: 'Voice input method',
    liveSpeechLabel: 'Live Speech',
    recordTranscribeLabel: 'Record & Transcribe',
    commitAddLabel: (min) => `Add ${min}m to Today`,
    commitUpdateLabel: (min) => `Update Today (${min}m)`,
    committedLabel: 'Added to Today’s plan',
    startSessionLabel: (min) => `Start ${min}m session`,
    replanPromptLabel: 'Review recovery plan',
    reviewTranscriptHeading: 'Check what PACE heard before sending',
    confirmAndSendLabel: 'Confirm & send',
    discardLabel: 'Discard',
    listeningHintLive: 'Aaram se bolo. Khatam hone par Stop & send tap karo.',
    listeningHintRecorder: 'Recording chal rahi hai. Bol kar Stop & send tap karo.',
    waitingForVoice: 'Aapki awaaz ka intezaar hai…',
    recordingAudio: 'Awaaz record ho rahi hai…',
    thinkingInline: 'PACE aapka plan dekh kar soch raha hai…',
    transcribingInline: 'Aapki baat likh raha hoon…',
    emptyHeading: 'PACE sunne ke liye ready hai.',
    emptySubtext: 'Speak tap karo ya neeche likh kar batao aaj padhai kaisi chal rahi hai.',
    promptsToggleLabel: 'Ideas',
    quickChips: [
      {
        label: '3 din ka backlog',
        prompt: '3 din se padhai nahi hui, Sunday ko mock test hai aur aaj sirf 4 ghante hain.',
      },
      {
        label: 'Start nahi ho raha',
        prompt: 'Honestly 2 ghante phone scroll kar diya, ab Electrostatics start karne ka mann nahi.',
      },
      {
        label: 'Lectures hue, PYQ nahi',
        prompt: 'Aaj 4 lectures dekh liye par ek bhi PYQ solve nahi hua.',
      },
      {
        label: 'Next 30 min?',
        prompt: 'Next 30 minutes mein sabse useful kya padhoon?',
      },
    ],
  },
  english: {
    readyStatus: 'Ready when you are',
    listeningStatus: 'Listening…',
    transcribingStatus: 'Understanding what you said…',
    thinkingStatus: 'Checking your plan…',
    preparingAudioStatus: 'Preparing voice…',
    speakingStatus: 'PACE is speaking',
    pausedSpeechStatus: 'Voice paused',
    restingStatus: 'Session active · quiet mode',
    encouragingStatus: 'Solid next step',
    errorStatus: 'Voice paused',
    inputPlaceholder: 'Speak or write naturally…',
    speakLabel: 'Speak',
    sendLabel: 'Send',
    stopAndSendLabel: 'Stop & send',
    cancelLabel: 'Cancel',
    typeInsteadLabel: 'Type instead',
    pauseLabel: 'Pause',
    resumeLabel: 'Resume',
    stopVoiceLabel: 'Stop',
    listenLabel: 'Listen',
    stopLabel: 'Stop',
    voiceOnLabel: 'Voice on',
    mutedLabel: 'Muted',
    moreOptionsLabel: 'More mentor options',
    replanMenuLabel: 'Replan today & backlog',
    startSessionMenuLabel: 'Start open study session',
    speechModeTitle: 'Voice input method',
    liveSpeechLabel: 'Live Speech',
    recordTranscribeLabel: 'Record & Transcribe',
    commitAddLabel: (min) => `Add ${min}m to Today`,
    commitUpdateLabel: (min) => `Update Today (${min}m)`,
    committedLabel: 'Added to Today’s plan',
    startSessionLabel: (min) => `Start ${min}m session`,
    replanPromptLabel: 'Review recovery plan',
    reviewTranscriptHeading: 'Check what PACE heard before sending',
    confirmAndSendLabel: 'Confirm & send',
    discardLabel: 'Discard',
    listeningHintLive: 'Speak naturally. Tap Stop & send when finished, or Cancel.',
    listeningHintRecorder: 'Recording audio. Tap Stop & send when done, or Cancel.',
    waitingForVoice: 'Waiting for your voice…',
    recordingAudio: 'Recording your voice…',
    thinkingInline: 'PACE is checking your plan and thinking…',
    transcribingInline: 'Converting your voice cleanly…',
    emptyHeading: 'Your mentor is ready when you are.',
    emptySubtext: 'Tap Speak or type below to share how your study day is going.',
    promptsToggleLabel: 'Ideas',
    quickChips: [
      {
        label: 'Fell behind 3 days',
        prompt: 'I missed three days of study, have a mock test on Sunday, and only 4 hours today.',
      },
      {
        label: 'Hard to start',
        prompt: 'Honestly, I wasted two hours scrolling and now I do not feel like starting Physics.',
      },
      {
        label: 'Lectures, no PYQs',
        prompt: 'I watched four lectures today but solved zero practice questions.',
      },
      {
        label: 'Next 30 minutes?',
        prompt: 'What is the best thing to study for the next 30 minutes?',
      },
    ],
  },
  hindi: {
    readyStatus: 'जब तैयार हों, बात करें',
    listeningStatus: 'सुन रहा हूँ…',
    transcribingStatus: 'आपकी बात समझ रहा हूँ…',
    thinkingStatus: 'प्लान देखकर सोच रहा हूँ…',
    preparingAudioStatus: 'आवाज़ तैयार हो रही है…',
    speakingStatus: 'PACE बोल रहा है',
    pausedSpeechStatus: 'आवाज़ रुकी है',
    restingStatus: 'सेशन चल रहा है · शांत मोड',
    encouragingStatus: 'बहुत अच्छा कदम!',
    errorStatus: 'आवाज़ रुकी है',
    inputPlaceholder: 'बोलें या यहाँ लिखें…',
    speakLabel: 'बोलें',
    sendLabel: 'भेजें',
    stopAndSendLabel: 'रोकें और भेजें',
    cancelLabel: 'रद्द करें',
    typeInsteadLabel: 'लिखकर बताएं',
    pauseLabel: 'रोकें',
    resumeLabel: 'जारी रखें',
    stopVoiceLabel: 'बंद करें',
    listenLabel: 'सुनें',
    stopLabel: 'बंद करें',
    voiceOnLabel: 'आवाज़ चालू',
    mutedLabel: 'म्यूट',
    moreOptionsLabel: 'अन्य विकल्प',
    replanMenuLabel: 'आज का प्लान और बैकलॉग सुधारें',
    startSessionMenuLabel: 'नया स्टडी सेशन शुरू करें',
    speechModeTitle: 'बोलने का तरीका',
    liveSpeechLabel: 'लाइव स्पीच',
    recordTranscribeLabel: 'रिकॉर्ड और लिखें',
    commitAddLabel: (min) => `आज में जोड़ें (${min} मि.)`,
    commitUpdateLabel: (min) => `आज का टास्क अपडेट (${min} मि.)`,
    committedLabel: 'आज के प्लान में जुड़ गया',
    startSessionLabel: (min) => `${min} मि. सेशन शुरू करें`,
    replanPromptLabel: 'रिकवरी प्लान देखें',
    reviewTranscriptHeading: 'भेजने से पहले जांच लें कि PACE ने क्या सुना',
    confirmAndSendLabel: 'पुष्टि करें और भेजें',
    discardLabel: 'हटाएं',
    listeningHintLive: 'आराम से बोलें। पूरा होने पर रोकें और भेजें दबाएं।',
    listeningHintRecorder: 'रिकॉर्डिंग चालू है। पूरा होने पर रोकें और भेजें दबाएं।',
    waitingForVoice: 'आपकी आवाज़ की प्रतीक्षा है…',
    recordingAudio: 'आवाज़ रिकॉर्ड हो रही है…',
    thinkingInline: 'PACE आपका प्लान देखकर सोच रहा है…',
    transcribingInline: 'आपकी आवाज़ को टेक्स्ट में बदल रहा हूँ…',
    emptyHeading: 'आपका मेंटर सुनने के लिए तैयार है।',
    emptySubtext: 'बोलें दबाएं या नीचे लिखकर बताएं आज पढ़ाई कैसी चल रही है।',
    promptsToggleLabel: 'सुझाव',
    quickChips: [
      {
        label: '3 दिन का बैकलॉग',
        prompt: 'तीन दिन से पढ़ाई नहीं हुई, रविवार को मॉक टेस्ट है और आज सिर्फ 4 घंटे हैं।',
      },
      {
        label: 'शुरू करने का मन नहीं',
        prompt: 'सच कहूँ तो 2 घंटे फोन में निकल गए, अब इलेक्ट्रोस्टैटिक्स शुरू करने का मन नहीं है।',
      },
      {
        label: 'लेक्चर हुए, PYQ नहीं',
        prompt: 'आज 4 लेक्चर देख लिए पर एक भी PYQ नहीं लगाया।',
      },
      {
        label: 'अगले 30 मिनट?',
        prompt: 'अगले 30 मिनट में सबसे ज़रूरी क्या पढ़ना चाहिए?',
      },
    ],
  },
};

export function getMentorUiCopy(language: LanguageMode): MentorLocalizedCopy {
  return MENTOR_UI_COPY[language] ?? MENTOR_UI_COPY.hinglish;
}

/**
 * Concept C rising voice sheet visibility rule:
 * Sheet elevates during active speech capture (`listening`) and audio transcription (`transcribing`),
 * then lowers automatically once the turn moves to `thinking`, `speaking`, `idle`, or `error`
 * so the incoming reply and recovery actions stay unobstructed in the conversation canvas.
 */
export function shouldShowRisingVoiceSheet(
  voiceStatus: VoiceInteractionState,
  processingPhase: VoiceProcessingPhase | null,
): boolean {
  if (voiceStatus === 'listening') return true;
  if (voiceStatus === 'processing' && processingPhase === 'transcribing') return true;
  return false;
}

/**
 * Resolves the single-line honest presence label beside Fold on Mentor.
 */
export function resolveMentorPresenceStatus(options: {
  language: LanguageMode;
  foldState: FoldState;
  voiceStatus: VoiceInteractionState;
  processingPhase: VoiceProcessingPhase | null;
  isSpeechPaused: boolean;
}): string {
  const copy = getMentorUiCopy(options.language);

  if (options.foldState === 'resting') return copy.restingStatus;
  if (options.voiceStatus === 'listening') return copy.listeningStatus;
  if (options.voiceStatus === 'processing') {
    if (options.processingPhase === 'transcribing') return copy.transcribingStatus;
    if (options.processingPhase === 'preparing_audio') return copy.preparingAudioStatus;
    return copy.thinkingStatus;
  }
  if (options.voiceStatus === 'speaking') {
    return options.isSpeechPaused ? copy.pausedSpeechStatus : copy.speakingStatus;
  }
  if (options.voiceStatus === 'error') return copy.errorStatus;
  if (options.foldState === 'encouraging') return copy.encouragingStatus;
  return copy.readyStatus;
}

/**
 * Anti-distraction rule for long spoken explanations:
 * After the initial speaking onset window (~7s), Fold settles calmly into `idle`
 * motion so it never bobs continuously while a student reads a detailed NEET explanation.
 */
export function resolveCalmMentorFoldState(
  foldState: FoldState,
  isLongSpeechCalmed: boolean,
): FoldState {
  if (foldState === 'speaking' && isLongSpeechCalmed) {
    return 'idle';
  }
  return foldState;
}

/**
 * Normalizes a task/commitment title to meaningful tokens for deduplication matching.
 */
function extractTopicTokens(text: string): Set<string> {
  const stopWords = new Set([
    'the',
    'and',
    'for',
    'with',
    'from',
    'first',
    'core',
    'concept',
    'concepts',
    'ncert',
    'examples',
    'example',
    'pyq',
    'pyqs',
    'questions',
    'practice',
    'revision',
    'chapter',
    'min',
    'mins',
    'minutes',
    'step',
    'study',
    'session',
  ]);
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((tok) => tok.length >= 4 && !stopWords.has(tok));
  return new Set(tokens);
}

/**
 * Finds an existing incomplete Today task that represents the same subject & topic
 * as a suggested mentor commitment, preventing duplicate Today entries on Commit.
 */
export function findMatchingTodayTaskForCommitment(
  tasks: StudyTask[],
  commitment: Pick<SuggestedCommitment, 'title' | 'subject'>,
  todayStr: string,
): StudyTask | null {
  const commitmentTokens = extractTopicTokens(commitment.title);
  if (commitmentTokens.size === 0) return null;

  const candidates = tasks.filter(
    (t) =>
      t.date === todayStr &&
      t.subject === commitment.subject &&
      t.status !== 'completed' &&
      t.status !== 'deferred',
  );

  for (const task of candidates) {
    const taskTokens = extractTopicTokens(task.title);
    for (const tok of commitmentTokens) {
      if (taskTokens.has(tok)) {
        return task;
      }
    }
  }

  return null;
}

/**
 * Cycles language cleanly in 1 tap: Hinglish -> English -> Hindi -> Hinglish.
 */
export function getNextLanguageMode(current: LanguageMode): LanguageMode {
  if (current === 'hinglish') return 'english';
  if (current === 'english') return 'hindi';
  return 'hinglish';
}

export function getShortLanguageLabel(language: LanguageMode): string {
  if (language === 'english') return 'EN';
  if (language === 'hindi') return 'हिंदी';
  return 'Hinglish';
}

/**
 * Returns the ID of the most recent mentor message so the Reading Canvas can
 * keep PACE's latest response pinned and readable above the Rising Voice Sheet.
 */
export function findLatestMentorMessageId(
  messages: { id: string; role: 'mentor' | 'student' }[],
): string | null {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i].role === 'mentor') {
      return messages[i].id;
    }
  }
  return null;
}

