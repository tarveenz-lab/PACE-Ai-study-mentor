export type LanguageMode = 'hinglish' | 'english' | 'hindi';

export type Subject = 'Physics' | 'Chemistry' | 'Biology';

export type TaskType = 'learn' | 'practice' | 'revision' | 'mock_review';

export type TaskPriority = 'high' | 'medium' | 'low';

export type TaskStatus = 'pending' | 'in_progress' | 'partial' | 'completed' | 'deferred';

export type SyllabusStatus = 'not_started' | 'learning' | 'practice' | 'revision';

export type MentorMode =
  | 'support'
  | 'accountability'
  | 'strategy'
  | 'replanning'
  | 'celebration';

export type AppTab =
  | 'home'
  | 'mentor'
  | 'plan'
  | 'syllabus'
  | 'progress'
  | 'settings';

export type CheckInKind = 'morning' | 'milestone' | 'followup' | 'evening';

export interface CheckInSlot {
  enabled: boolean;
  time: string; // HH:MM 24h format
}

export type ReminderFrequency = 'off' | 'minimal' | 'balanced';

export interface CheckInPreferences {
  enabled: boolean;
  browserNotifications: boolean;
  quietHoursStart: string; // HH:MM
  quietHoursEnd: string; // HH:MM
  slots: Record<CheckInKind, CheckInSlot>;
  frequency?: ReminderFrequency;
  snoozedUntilMs?: number;
  lastNotificationAtMs?: number;
  notifiedKeys?: string[];
}

export interface VoicePreferences {
  autoSpeak: boolean;
  voiceEngine: 'gemini' | 'browser';
}

export interface StudentProfile {
  name: string;
  exam: string;
  examDate: string; // YYYY-MM-DD
  prepLevel: string;
  dailyHours: number;
  studyRoutine: string;
  weakSubjects: Subject[];
  biggestStruggle: string;
  language: LanguageMode;
  onboarded: boolean;
}

export interface StudyTask {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  subject: Subject;
  chapter?: string;
  type: TaskType;
  priority: TaskPriority;
  durationMin: number;
  completedMin?: number;
  status: TaskStatus;
  scheduledSlot?: string;
  notes?: string;
  obstacleReason?: string;
  postponeCount?: number;
  isCommitted?: boolean;
}

export interface SyllabusTopic {
  id: string;
  subject: Subject;
  unit: string;
  chapter: string;
  ncertClass: '11' | '12';
  weightage: 'high' | 'medium' | 'low';
  status: SyllabusStatus;
  isWeak: boolean;
  lastStudied?: string;
}

export interface MockTestResult {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  totalScore: number; // out of 720
  physics: number; // out of 180
  chemistry: number; // out of 180
  biology: number; // out of 360
  weakNotes?: string;
}

export interface DecisionAssessment {
  planned: string;
  happened: string;
  obstacle: string;
  need: string;
  nextCommitment: string;
}

export interface SuggestedCommitment {
  title: string;
  subject: Subject;
  durationMin: number;
  taskType: TaskType;
  startsInLabel: string;
}

export interface MentorMessage {
  id: string;
  role: 'student' | 'mentor';
  text: string;
  timestamp: string;
  mode?: MentorMode;
  language?: LanguageMode;
  assessment?: DecisionAssessment;
  suggestedCommitment?: SuggestedCommitment;
  commitmentAccepted?: boolean;
  isCheckIn?: boolean;
  checkInKind?: CheckInKind;
}

export interface RecoveryPlanTask {
  title: string;
  subject: Subject;
  type: TaskType;
  priority: TaskPriority;
  durationMin: number;
  reason: string;
}

export interface DeferredOrDroppedItem {
  taskId?: string;
  title: string;
  subject: Subject;
  reason: string;
}

export interface RecoveryPlanResult {
  mentorExplanation: string;
  prioritizedToday: RecoveryPlanTask[];
  deferred: DeferredOrDroppedItem[];
  dropped: DeferredOrDroppedItem[];
  immediateFirstStep: SuggestedCommitment;
}

export interface OnboardingDraft {
  name: string;
  exam: string;
  examDate: string;
  prepLevel: string;
  dailyHours: number;
  studyRoutine: string;
  weakSubjects: Subject[];
  biggestStruggle: string;
  checkInStyle: string;
  language: LanguageMode;
}

// Phase 4: Study Session & Break Lifecycle
export type StudySessionState =
  | 'READY'
  | 'RUNNING'
  | 'PAUSED'
  | 'COMPLETED'
  | 'CANCELLED';

export type StudySessionOrigin = 'home' | 'plan' | 'mentor' | 'manual';

export type StudySessionOutcome =
  | 'finished'
  | 'partial'
  | 'struggling'
  | 'interrupted';

export interface StudySession {
  id: string;
  taskId?: string;
  taskTitle?: string;
  subject?: Subject;
  topic: string;
  goal: string;
  priority?: TaskPriority;
  plannedDurationSec: number;
  state: StudySessionState;
  origin: StudySessionOrigin;
  createdAtMs: number;
  startedAtMs?: number;
  lastResumedAtMs?: number;
  pausedAtMs?: number;
  endedAtMs?: number;
  accumulatedStudySec: number;
  accumulatedPauseSec: number;
  endedEarly?: boolean;
  outcome?: StudySessionOutcome;
  reflection?: string;
  taskConfirmedCompleted?: boolean;
  completionNotified?: boolean;
}

export interface StudySessionRecord {
  id: string;
  date: string; // YYYY-MM-DD
  taskId?: string;
  taskTitle?: string;
  subject?: Subject;
  topic: string;
  goal: string;
  origin: StudySessionOrigin;
  plannedDurationSec: number;
  actualStudySec: number;
  pauseDurationSec: number;
  status: 'completed' | 'ended_early' | 'cancelled';
  outcome?: StudySessionOutcome;
  reflection?: string;
  startedAtMs?: number;
  endedAtMs: number;
}

export type BreakState = 'READY' | 'RUNNING' | 'PAUSED' | 'COMPLETED';

export interface BreakSession {
  id: string;
  state: BreakState;
  plannedDurationSec: number;
  createdAtMs: number;
  startedAtMs?: number;
  lastResumedAtMs?: number;
  pausedAtMs?: number;
  endedAtMs?: number;
  accumulatedSec: number;
  completionNotified?: boolean;
}

export type SessionEventType =
  | 'started'
  | 'paused'
  | 'ended_early'
  | 'completed'
  | 'struggled'
  | 'interrupted'
  | 'break_ended';

export interface SessionEventSummary {
  type: SessionEventType;
  timestampMs: number;
  summary: string;
  taskTitle?: string;
  subject?: Subject;
  actualStudyMin?: number;
}

export interface SessionPreferences {
  defaultDurationMin: number;
  defaultBreakMin: number;
}

export interface SessionStartDraft {
  origin: StudySessionOrigin;
  taskId?: string;
  taskTitle?: string;
  subject?: Subject;
  topic?: string;
  goal?: string;
  priority?: TaskPriority;
  durationMin?: number;
  /** Optional explicit seconds override used for automated verification */
  plannedDurationSec?: number;
}

export interface PaceAppState {
  profile: StudentProfile;
  tasks: StudyTask[];
  syllabus: SyllabusTopic[];
  mockTests: MockTestResult[];
  messages: MentorMessage[];
  checkInPrefs: CheckInPreferences;
  voicePrefs: VoicePreferences;
  completedCheckInsToday: string[]; // `${date}:${kind}`
  activeCommitmentId?: string;
  activeSession: StudySession | null;
  activeBreak: BreakSession | null;
  sessionHistory: StudySessionRecord[];
  sessionPrefs: SessionPreferences;
  lastSessionEvent: SessionEventSummary | null;
}
