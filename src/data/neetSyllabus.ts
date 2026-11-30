import type {
  CheckInPreferences,
  MentorMessage,
  MockTestResult,
  PaceAppState,
  SessionPreferences,
  StudentProfile,
  StudySessionRecord,
  StudyTask,
  SyllabusTopic,
  VoicePreferences,
} from '../types/pace';
import { addDays, formatLocalDate } from '../domain/paceEngine';

export const NEET_SYLLABUS_SEED: Omit<SyllabusTopic, 'status' | 'isWeak' | 'lastStudied'>[] = [
  // Physics
  { id: 'phy-kinematics', subject: 'Physics', unit: 'Mechanics', chapter: 'Kinematics & Motion in a Plane', ncertClass: '11', weightage: 'medium' },
  { id: 'phy-nlm', subject: 'Physics', unit: 'Mechanics', chapter: 'Laws of Motion & Friction', ncertClass: '11', weightage: 'high' },
  { id: 'phy-wep', subject: 'Physics', unit: 'Mechanics', chapter: 'Work, Energy & Power', ncertClass: '11', weightage: 'high' },
  { id: 'phy-rotational', subject: 'Physics', unit: 'Mechanics', chapter: 'System of Particles & Rotational Motion', ncertClass: '11', weightage: 'high' },
  { id: 'phy-thermo', subject: 'Physics', unit: 'Thermal Physics', chapter: 'Thermodynamics & Kinetic Theory', ncertClass: '11', weightage: 'high' },
  { id: 'phy-electrostatics', subject: 'Physics', unit: 'Electromagnetism', chapter: 'Electrostatics & Capacitance', ncertClass: '12', weightage: 'high' },
  { id: 'phy-current', subject: 'Physics', unit: 'Electromagnetism', chapter: 'Current Electricity', ncertClass: '12', weightage: 'high' },
  { id: 'phy-magnetism', subject: 'Physics', unit: 'Electromagnetism', chapter: 'Moving Charges & Magnetism', ncertClass: '12', weightage: 'high' },
  { id: 'phy-optics', subject: 'Physics', unit: 'Optics', chapter: 'Ray & Wave Optics', ncertClass: '12', weightage: 'high' },
  { id: 'phy-modern', subject: 'Physics', unit: 'Modern Physics', chapter: 'Dual Nature, Atoms & Nuclei', ncertClass: '12', weightage: 'high' },
  { id: 'phy-semi', subject: 'Physics', unit: 'Electronics', chapter: 'Semiconductor Electronics', ncertClass: '12', weightage: 'high' },

  // Chemistry
  { id: 'chem-mole', subject: 'Chemistry', unit: 'Physical Chemistry', chapter: 'Some Basic Concepts & Stoichiometry', ncertClass: '11', weightage: 'medium' },
  { id: 'chem-bonding', subject: 'Chemistry', unit: 'Inorganic Chemistry', chapter: 'Chemical Bonding & Molecular Structure', ncertClass: '11', weightage: 'high' },
  { id: 'chem-equilibrium', subject: 'Chemistry', unit: 'Physical Chemistry', chapter: 'Chemical & Ionic Equilibrium', ncertClass: '11', weightage: 'high' },
  { id: 'chem-goc', subject: 'Chemistry', unit: 'Organic Chemistry', chapter: 'General Organic Chemistry (GOC)', ncertClass: '11', weightage: 'high' },
  { id: 'chem-hydrocarbons', subject: 'Chemistry', unit: 'Organic Chemistry', chapter: 'Hydrocarbons', ncertClass: '11', weightage: 'high' },
  { id: 'chem-solutions', subject: 'Chemistry', unit: 'Physical Chemistry', chapter: 'Solutions & Electrochemistry', ncertClass: '12', weightage: 'high' },
  { id: 'chem-kinetics', subject: 'Chemistry', unit: 'Physical Chemistry', chapter: 'Chemical Kinetics', ncertClass: '12', weightage: 'medium' },
  { id: 'chem-coord', subject: 'Chemistry', unit: 'Inorganic Chemistry', chapter: 'Coordination Compounds', ncertClass: '12', weightage: 'high' },
  { id: 'chem-aldehydes', subject: 'Chemistry', unit: 'Organic Chemistry', chapter: 'Aldehydes, Ketones & Carboxylic Acids', ncertClass: '12', weightage: 'high' },
  { id: 'chem-biomolecules', subject: 'Chemistry', unit: 'Organic Chemistry', chapter: 'Biomolecules', ncertClass: '12', weightage: 'medium' },

  // Biology
  { id: 'bio-cell', subject: 'Biology', unit: 'Cell Structure', chapter: 'Cell: The Unit of Life & Cell Cycle', ncertClass: '11', weightage: 'high' },
  { id: 'bio-plant-phys', subject: 'Biology', unit: 'Plant Physiology', chapter: 'Photosynthesis & Respiration in Plants', ncertClass: '11', weightage: 'high' },
  { id: 'bio-human-resp', subject: 'Biology', unit: 'Human Physiology', chapter: 'Breathing, Body Fluids & Circulation', ncertClass: '11', weightage: 'high' },
  { id: 'bio-neural', subject: 'Biology', unit: 'Human Physiology', chapter: 'Neural Control & Chemical Coordination', ncertClass: '11', weightage: 'high' },
  { id: 'bio-repro', subject: 'Biology', unit: 'Reproduction', chapter: 'Human Reproduction & Sexual Reproduction in Plants', ncertClass: '12', weightage: 'high' },
  { id: 'bio-genetics', subject: 'Biology', unit: 'Genetics & Evolution', chapter: 'Principles of Inheritance & Molecular Basis', ncertClass: '12', weightage: 'high' },
  { id: 'bio-biotech', subject: 'Biology', unit: 'Biotechnology', chapter: 'Biotechnology: Principles & Applications', ncertClass: '12', weightage: 'high' },
  { id: 'bio-health', subject: 'Biology', unit: 'Biology & Human Welfare', chapter: 'Human Health and Disease', ncertClass: '12', weightage: 'medium' },
  { id: 'bio-ecology', subject: 'Biology', unit: 'Ecology', chapter: 'Organisms, Populations & Ecosystem', ncertClass: '12', weightage: 'high' },
];

export const DEFAULT_CHECKIN_PREFS: CheckInPreferences = {
  enabled: true,
  browserNotifications: false,
  quietHoursStart: '22:30',
  quietHoursEnd: '06:30',
  frequency: 'balanced',
  slots: {
    morning: { enabled: true, time: '08:00' },
    milestone: { enabled: true, time: '14:00' },
    followup: { enabled: true, time: '18:30' },
    evening: { enabled: true, time: '21:15' },
  },
  notifiedKeys: [],
};

export const DEFAULT_VOICE_PREFS: VoicePreferences = {
  autoSpeak: true,
  voiceEngine: 'gemini',
};

export const DEFAULT_SESSION_PREFS: SessionPreferences = {
  defaultDurationMin: 25,
  defaultBreakMin: 5,
};

export function createFreshSyllabus(weakSubjects: ('Physics' | 'Chemistry' | 'Biology')[] = ['Physics']): SyllabusTopic[] {
  return NEET_SYLLABUS_SEED.map((item) => ({
    ...item,
    status: 'not_started',
    isWeak: weakSubjects.includes(item.subject) && item.weightage === 'high' && ['phy-electrostatics', 'phy-rotational', 'chem-equilibrium'].includes(item.id),
  }));
}

export function createSeededDemoState(baseDate: Date = new Date()): PaceAppState {
  const today = formatLocalDate(baseDate);
  const yesterday = addDays(today, -1);
  const twoDaysAgo = addDays(today, -2);
  const threeDaysAgo = addDays(today, -3);
  const tomorrow = addDays(today, 1);
  const dayAfter = addDays(today, 2);

  const profile: StudentProfile = {
    name: 'Aarav',
    exam: 'NEET UG',
    examDate: '2027-05-02',
    prepLevel: 'Class 12 + Online Coaching (PW Lakshya)',
    dailyHours: 5,
    studyRoutine: 'School till 2 PM, online lectures 4–6:30 PM, self-study in evening',
    weakSubjects: ['Physics'],
    biggestStruggle: 'Physics numericals backlog and evening phone distraction',
    language: 'hinglish',
    onboarded: true,
  };

  const syllabus: SyllabusTopic[] = NEET_SYLLABUS_SEED.map((topic) => {
    const statusMap: Record<string, SyllabusTopic['status']> = {
      'phy-kinematics': 'revision',
      'phy-nlm': 'practice',
      'phy-wep': 'practice',
      'phy-rotational': 'learning',
      'phy-thermo': 'learning',
      'phy-electrostatics': 'learning',
      'phy-current': 'not_started',
      'chem-mole': 'revision',
      'chem-bonding': 'revision',
      'chem-equilibrium': 'learning',
      'chem-goc': 'practice',
      'chem-hydrocarbons': 'practice',
      'chem-solutions': 'learning',
      'bio-cell': 'revision',
      'bio-plant-phys': 'practice',
      'bio-human-resp': 'revision',
      'bio-neural': 'practice',
      'bio-repro': 'revision',
      'bio-genetics': 'learning',
      'bio-biotech': 'practice',
      'bio-ecology': 'not_started',
    };
    const weakIds = new Set(['phy-electrostatics', 'phy-rotational', 'chem-equilibrium', 'bio-genetics']);
    return {
      ...topic,
      status: statusMap[topic.id] ?? 'not_started',
      isWeak: weakIds.has(topic.id),
      lastStudied: statusMap[topic.id] ? yesterday : undefined,
    };
  });

  const tasks: StudyTask[] = [
    // Past days for realistic weekly consistency + backlog context
    {
      id: 'task-past-1',
      date: threeDaysAgo,
      title: 'NCERT Reading: Human Reproduction (Pages 42–51)',
      subject: 'Biology',
      chapter: 'Human Reproduction',
      type: 'revision',
      priority: 'high',
      durationMin: 45,
      completedMin: 45,
      status: 'completed',
    },
    {
      id: 'task-past-2',
      date: threeDaysAgo,
      title: 'GOC Reaction Intermediates — 30 PYQs',
      subject: 'Chemistry',
      chapter: 'General Organic Chemistry (GOC)',
      type: 'practice',
      priority: 'high',
      durationMin: 40,
      completedMin: 40,
      status: 'completed',
    },
    {
      id: 'task-past-3',
      date: twoDaysAgo,
      title: 'Electrostatics Lecture 04 — Gauss Law',
      subject: 'Physics',
      chapter: 'Electrostatics & Capacitance',
      type: 'learn',
      priority: 'high',
      durationMin: 60,
      completedMin: 25,
      status: 'partial',
      obstacleReason: 'Got stuck on symmetry problems and lost focus',
      postponeCount: 2,
    },
    {
      id: 'task-past-4',
      date: yesterday,
      title: 'Ionic Equilibrium pH Numericals (25 Questions)',
      subject: 'Chemistry',
      chapter: 'Chemical & Ionic Equilibrium',
      type: 'practice',
      priority: 'medium',
      durationMin: 45,
      completedMin: 0,
      status: 'pending',
      postponeCount: 1,
    },
    {
      id: 'task-past-5',
      date: yesterday,
      title: 'Biotechnology NCERT Highlight Review',
      subject: 'Biology',
      chapter: 'Biotechnology: Principles & Applications',
      type: 'revision',
      priority: 'high',
      durationMin: 35,
      completedMin: 35,
      status: 'completed',
    },

    // Today's 3-day active starter plan
    {
      id: 'task-today-1',
      date: today,
      title: 'Biology NCERT: Molecular Basis of Inheritance (DNA Replication)',
      subject: 'Biology',
      chapter: 'Principles of Inheritance & Molecular Basis',
      type: 'revision',
      priority: 'high',
      durationMin: 40,
      completedMin: 40,
      status: 'completed',
      scheduledSlot: '08:15 AM',
    },
    {
      id: 'task-today-2',
      date: today,
      title: 'Electrostatics: Gauss Law core concepts + 8 NCERT examples',
      subject: 'Physics',
      chapter: 'Electrostatics & Capacitance',
      type: 'practice',
      priority: 'high',
      durationMin: 35,
      completedMin: 0,
      status: 'pending',
      scheduledSlot: '05:00 PM',
      notes: 'Start with just 1st concept — phone in another room for 35 min.',
      postponeCount: 2,
      isCommitted: true,
    },
    {
      id: 'task-today-3',
      date: today,
      title: 'Organic Chemistry: GOC Acidity & Basicity — 20 NEET PYQs',
      subject: 'Chemistry',
      chapter: 'General Organic Chemistry (GOC)',
      type: 'practice',
      priority: 'high',
      durationMin: 45,
      completedMin: 0,
      status: 'pending',
      scheduledSlot: '06:30 PM',
    },
    {
      id: 'task-today-4',
      date: today,
      title: 'Review Sunday Part-Test Mistakes (Physics & Chemistry)',
      subject: 'Physics',
      type: 'mock_review',
      priority: 'medium',
      durationMin: 30,
      completedMin: 0,
      status: 'pending',
      scheduledSlot: '08:30 PM',
    },

    // Tomorrow (Day 2)
    {
      id: 'task-tmrw-1',
      date: tomorrow,
      title: 'Current Electricity: Kirchhoff Laws Lecture + Formula Sheet',
      subject: 'Physics',
      chapter: 'Current Electricity',
      type: 'learn',
      priority: 'high',
      durationMin: 55,
      status: 'pending',
      scheduledSlot: '04:30 PM',
    },
    {
      id: 'task-tmrw-2',
      date: tomorrow,
      title: 'Chemical Bonding Quick NCERT Diagrams & Exceptions',
      subject: 'Chemistry',
      chapter: 'Chemical Bonding & Molecular Structure',
      type: 'revision',
      priority: 'medium',
      durationMin: 35,
      status: 'pending',
      scheduledSlot: '06:30 PM',
    },
    {
      id: 'task-tmrw-3',
      date: tomorrow,
      title: 'Plant Physiology: C3 vs C4 Pathway 25 MCQs',
      subject: 'Biology',
      chapter: 'Photosynthesis & Respiration in Plants',
      type: 'practice',
      priority: 'high',
      durationMin: 40,
      status: 'pending',
      scheduledSlot: '08:00 PM',
    },

    // Day 3
    {
      id: 'task-d3-1',
      date: dayAfter,
      title: 'Mini Timed Block: 30 Mixed Physics + Chem PYQs',
      subject: 'Physics',
      type: 'practice',
      priority: 'high',
      durationMin: 45,
      status: 'pending',
      scheduledSlot: '05:00 PM',
    },
    {
      id: 'task-d3-2',
      date: dayAfter,
      title: 'Genetics Pedigree & Mendelian Crosses Revision',
      subject: 'Biology',
      chapter: 'Principles of Inheritance & Molecular Basis',
      type: 'revision',
      priority: 'high',
      durationMin: 40,
      status: 'pending',
      scheduledSlot: '07:00 PM',
    },
  ];

  const mockTests: MockTestResult[] = [
    {
      id: 'mock-1',
      date: addDays(today, -21),
      title: 'Part Test 01 — Mechanics & Cell Bio',
      totalScore: 492,
      physics: 96,
      chemistry: 124,
      biology: 272,
      weakNotes: 'Left 14 Physics numericals unattempted due to time crunch.',
    },
    {
      id: 'mock-2',
      date: addDays(today, -14),
      title: 'Part Test 02 — GOC & Human Physiology',
      totalScore: 528,
      physics: 108,
      chemistry: 132,
      biology: 288,
      weakNotes: 'Better Bio speed; silly sign errors in Electrostatics.',
    },
    {
      id: 'mock-3',
      date: addDays(today, -7),
      title: 'Part Test 03 — Electromagnetism & Genetics',
      totalScore: 554,
      physics: 118,
      chemistry: 138,
      biology: 298,
      weakNotes: 'Improved accuracy in GOC; Gauss Law still feels shaky.',
    },
  ];

  const messages: MentorMessage[] = [
    {
      id: 'msg-welcome-1',
      role: 'mentor',
      mode: 'support',
      language: 'hinglish',
      timestamp: new Date(baseDate.getTime() - 1000 * 60 * 35).toISOString(),
      text: 'Aarav, accha laga ki tumne subah Biology NCERT DNA Replication complete kar liya. Ab next commitment Electrostatics (Gauss Law) ka hai — pichle do din se yeh postpone hua hai. Seedha bolo, kya chapter tough lag raha hai ya shaam ko focus toot jaata hai?',
      assessment: {
        planned: 'Electrostatics Gauss Law core concepts + 8 NCERT examples (35 min)',
        happened: 'Morning Biology revision completed; Physics task postponed twice earlier',
        obstacle: 'Possible conceptual friction or evening distraction — checking before assuming',
        need: 'Clarify the real blocker and lower activation friction',
        nextCommitment: '35-min focused Electrostatics block with phone away',
      },
      suggestedCommitment: {
        title: 'Electrostatics: Gauss Law first concept + 4 NCERT examples',
        subject: 'Physics',
        durationMin: 30,
        taskType: 'practice',
        startsInLabel: 'Next 30 mins',
      },
    },
  ];

  const demoSessionHistory: StudySessionRecord[] = [
    {
      id: 'session-demo-today-1',
      date: today,
      taskId: 'task-today-1',
      taskTitle: 'Biology NCERT: Molecular Basis of Inheritance (DNA Replication)',
      subject: 'Biology',
      topic: 'Principles of Inheritance & Molecular Basis',
      goal: 'Complete DNA Replication NCERT reading & diagram cues',
      origin: 'home',
      plannedDurationSec: 40 * 60,
      actualStudySec: 40 * 60,
      pauseDurationSec: 120,
      status: 'completed',
      outcome: 'finished',
      reflection: 'Finished DNA replication enzymes cleanly.',
      startedAtMs: baseDate.getTime() - 1000 * 60 * 140,
      endedAtMs: baseDate.getTime() - 1000 * 60 * 98,
    },
  ];

  return {
    profile,
    tasks,
    syllabus,
    mockTests,
    messages,
    checkInPrefs: DEFAULT_CHECKIN_PREFS,
    voicePrefs: DEFAULT_VOICE_PREFS,
    completedCheckInsToday: [],
    activeCommitmentId: 'task-today-2',
    activeSession: null,
    activeBreak: null,
    sessionHistory: demoSessionHistory,
    sessionPrefs: DEFAULT_SESSION_PREFS,
    lastSessionEvent: null,
  };
}

export function createEmptyOnboardingState(): PaceAppState {
  return {
    profile: {
      name: '',
      exam: 'NEET UG',
      examDate: '2027-05-02',
      prepLevel: '',
      dailyHours: 5,
      studyRoutine: '',
      weakSubjects: ['Physics'],
      biggestStruggle: '',
      language: 'hinglish',
      onboarded: false,
    },
    tasks: [],
    syllabus: createFreshSyllabus(['Physics']),
    mockTests: [],
    messages: [],
    checkInPrefs: DEFAULT_CHECKIN_PREFS,
    voicePrefs: DEFAULT_VOICE_PREFS,
    completedCheckInsToday: [],
    activeSession: null,
    activeBreak: null,
    sessionHistory: [],
    sessionPrefs: DEFAULT_SESSION_PREFS,
    lastSessionEvent: null,
  };
}
