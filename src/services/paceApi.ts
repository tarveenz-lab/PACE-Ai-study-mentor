import type { MentorContextPacket } from '../domain/mentorIntelligence';
import type {
  CheckInKind,
  DecisionAssessment,
  LanguageMode,
  MentorMessage,
  MentorMode,
  MockTestResult,
  OnboardingDraft,
  RecoveryPlanResult,
  StudentProfile,
  StudyTask,
  Subject,
  SuggestedCommitment,
  SyllabusTopic,
  TaskPriority,
  TaskType,
} from '../types/pace';

export interface MentorChatResponse {
  reply: string;
  mode: MentorMode;
  frameworkAssessment: DecisionAssessment;
  suggestedCommitment?: SuggestedCommitment;
  shouldOpenReplan: boolean;
  readyToGeneratePlan: boolean;
  extractedOnboarding?: Partial<OnboardingDraft> | null;
}

export interface StarterPlanResponse {
  mentorSummary: string;
  tasks: {
    dayOffset: number;
    title: string;
    subject: Subject;
    type: TaskType;
    priority: TaskPriority;
    durationMin: number;
    scheduledSlot?: string;
    notes?: string;
  }[];
}

async function postJson<T>(
  url: string,
  body: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `Request failed (${response.status})`);
  }
  return data as T;
}

export function sendMentorChat(payload: {
  userMessage: string;
  language: LanguageMode;
  profile: StudentProfile;
  todayDate: string;
  todayTasks: StudyTask[];
  backlogTasks: StudyTask[];
  weakTopics: SyllabusTopic[];
  recentMocks: MockTestResult[];
  history: Pick<MentorMessage, 'role' | 'text'>[];
  mentorContext?: MentorContextPacket | null;
  checkInContext?: { kind: CheckInKind; prompt: string } | null;
  isOnboarding?: boolean;
  onboardingDraft?: OnboardingDraft | null;
}): Promise<MentorChatResponse> {
  return postJson<MentorChatResponse>('/api/mentor/chat', payload);
}

export function generateStarterPlan(payload: {
  profile: StudentProfile;
  startDate: string;
  language: LanguageMode;
}): Promise<StarterPlanResponse> {
  return postJson<StarterPlanResponse>('/api/plan/starter', payload);
}

export function generateRecoveryPlan(payload: {
  situation: string;
  availableHoursToday: number;
  energyLevel: 'low' | 'medium' | 'high';
  upcomingMock: string;
  profile: StudentProfile;
  todayTasks: StudyTask[];
  backlogTasks: StudyTask[];
  tomorrowTasks?: StudyTask[];
  weakTopics: SyllabusTopic[];
  recentMocks?: MockTestResult[];
  language: LanguageMode;
}): Promise<RecoveryPlanResult> {
  return postJson<RecoveryPlanResult>('/api/plan/replan', payload);
}

export function requestGeminiTts(
  payload: {
    text: string;
    language: LanguageMode;
  },
  signal?: AbortSignal,
): Promise<{ audioBase64: string; mimeType: string }> {
  return postJson<{ audioBase64: string; mimeType: string }>(
    '/api/speech/tts',
    payload,
    signal,
  );
}

export function requestAudioTranscription(
  payload: {
    audioBase64: string;
    mimeType: string;
    language: LanguageMode;
  },
  signal?: AbortSignal,
): Promise<{ transcript: string }> {
  return postJson<{ transcript: string }>(
    '/api/speech/transcribe',
    payload,
    signal,
  );
}
