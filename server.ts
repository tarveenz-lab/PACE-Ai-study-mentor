import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { ThinkingLevel, Type } from '@google/genai';

import {
  createGeminiClient,
  FALLBACK_TEXT_MODEL,
  parseModelJson,
  PRIMARY_TEXT_MODEL,
  runWithModelFallback,
  runWithRetry,
  TRANSCRIBE_MODEL,
  TTS_MODEL,
} from './src/server/geminiClient.ts';
import { classifyGeminiError } from './src/server/geminiError.ts';
import {
  analyzeMentorTurn,
  buildMentorContextPacket,
  sanitizeRecoveryPlan,
  type MentorContextPacket,
} from './src/domain/mentorIntelligence.ts';
import { prepareTtsSpeechText } from './src/domain/voiceStateMachine.ts';
import type { RecoveryPlanResult } from './src/types/pace.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

function getLanguageInstruction(language: string): string {
  if (language === 'hindi') {
    return 'Respond in natural, warm, everyday spoken Hindi written in Devanagari script (हिंदी लिपि) — NEVER reply in Romanized Hinglish even if the student message contains Roman script. Keep common Indian exam terms natural in English (NCERT, mock test, backlog, revision, Physics, Chemistry, Biology, PYQs).';
  }
  if (language === 'english') {
    return 'Respond in clear, warm, natural Indian English suitable for a NEET UG student. Conversational, concise, and spoken-friendly.';
  }
  return 'Respond in natural, respectful Hinglish (Hindi written in clean Roman script mixed naturally with English exam terms like backlog, NCERT, PYQs, mock test, revision, lecture). Match how Indian NEET students and supportive mentors actually speak.';
}

function handleRouteError(
  route: string,
  err: unknown,
  res: express.Response,
): void {
  const classified = classifyGeminiError(err);
  console.error(
    JSON.stringify({
      service: 'pace-mentor',
      route,
      httpStatus: classified.httpStatus,
      errorCode: classified.errorCode,
      upstreamStatus: classified.upstreamStatus ?? null,
      upstreamReason: classified.upstreamReason ?? null,
      detail: classified.safeDetail,
    }),
  );
  res.status(classified.httpStatus).json({
    error: classified.userMessage,
    errorCode: classified.errorCode,
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '12mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'pace-mentor' });
  });

  // 1. Core Mentor Conversational Turn (supports regular mentoring & conversational onboarding)
  app.post('/api/mentor/chat', async (req, res) => {
    try {
      const {
        userMessage,
        language = 'hinglish',
        profile,
        todayDate,
        todayTasks = [],
        backlogTasks = [],
        tomorrowTasks = [],
        allTasks = [],
        syllabus = [],
        weakTopics = [],
        recentMocks = [],
        history = [],
        mentorContext = null,
        checkInContext,
        isOnboarding = false,
        onboardingDraft = null,
      } = req.body ?? {};

      if (!userMessage || typeof userMessage !== 'string' || !userMessage.trim()) {
        res.status(400).json({ error: 'Please say or type something for PACE.' });
        return;
      }

      const ai = createGeminiClient();
      const langRule = getLanguageInstruction(language);

      const effectiveTodayDate =
        typeof todayDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(todayDate)
          ? todayDate
          : new Date().toISOString().slice(0, 10);

      const contextPacket: MentorContextPacket | null = isOnboarding
        ? null
        : mentorContext && typeof mentorContext === 'object' && mentorContext.student
          ? (mentorContext as MentorContextPacket)
          : buildMentorContextPacket({
              profile,
              todayDate: effectiveTodayDate,
              tasks: Array.isArray(allTasks) && allTasks.length > 0 ? allTasks : undefined,
              todayTasks: Array.isArray(todayTasks) ? todayTasks : [],
              backlogTasks: Array.isArray(backlogTasks) ? backlogTasks : [],
              tomorrowTasks: Array.isArray(tomorrowTasks) ? tomorrowTasks : [],
              syllabus: Array.isArray(syllabus) ? syllabus : [],
              weakTopics: Array.isArray(weakTopics) ? weakTopics : [],
              recentMocks: Array.isArray(recentMocks) ? recentMocks : [],
              language,
            });

      const turnAnalysis =
        !isOnboarding && contextPacket
          ? analyzeMentorTurn(userMessage.trim(), contextPacket)
          : null;

      const systemInstruction = isOnboarding
        ? `You are PACE, a warm, calm, voice-first AI study mentor for Indian NEET UG aspirants.
Tagline: Your preparation. Your pace. Your language.
${langRule}

You are guiding FIRST-TIME CONVERSATIONAL ONBOARDING. Do NOT feel like a bureaucratic form!
You want to naturally gather these details across 2–4 short conversational exchanges:
- Student's name
- Exam & target date (default NEET UG)
- Preparation level (e.g., Class 11, Class 12, Dropper, self-study or online coaching)
- Realistic daily self-study hours & current routine
- Weak subjects (Physics / Chemistry / Biology)
- Biggest struggle (backlog, distraction, revision, consistency, difficult numericals)
- Check-in preference (light / balanced / active accountability)

Rules:
- Keep each spoken reply concise (2–4 natural sentences max, easy to listen to aloud).
- Ask at most 2 related things at once so the student doesn't feel interrogated.
- Acknowledge what they just shared warmly, then smoothly ask for any remaining missing info.
- Once you have name, prepLevel, dailyHours, weakSubjects, and biggestStruggle, summarize clearly to confirm and set readyToGeneratePlan = true.
- Extract any new or updated onboarding fields into extractedOnboarding.`
        : `You are PACE, a calm, context-aware, voice-first AI study mentor for an Indian competitive exam (NEET UG) aspirant.
Tagline: Your preparation. Your pace. Your language.
${langRule}

STRICT FACTUAL GROUNDING (NEVER VIOLATE):
- Use ONLY facts present in the structured student context or recent conversation.
- NEVER fabricate mock dates, past scores, completed chapters, or events not present in context, and NEVER claim to remember something absent from context.
- If a detail is genuinely missing and needed (such as why a task was missed), ask one brief, natural question.

FIVE DYNAMIC MENTOR MODES (pick the mode that genuinely fits the student's message + context):
1. "support": Overwhelmed, anxious, tired, discouraged, or struggling to restart. Be calm and steady, immediately lower the workload to feel doable, and offer one small concrete restart step.
2. "accountability": Repeatedly postponing/avoiding a task or subject, or slipping into distraction. Name the pattern factually without shame or guilt, explore the real friction briefly if not yet stated, gently challenge avoidance, and lock in one realistic, small commitment.
3. "strategy": Conceptual difficulty in a subject (e.g., Physics numericals/concepts), mock error patterns, or passive lecture-heavy studying. Actually help them learn — give a crisp concept cue, step-by-step method, or targeted NCERT/PYQ micro-practice instead of dumping another timetable.
4. "replanning": Study time changed, schedule shifted, multiple missed days, or backlog before a mock. Prioritize high-yield/prerequisite/mock-critical items for today's real hours, explicitly name what gets deferred or dropped without overloading tomorrow, explain the key trade-off briefly, and give one immediate first step. Set shouldOpenReplan = true.
5. "celebration": Student completed their planned tasks or made concrete progress. Recognize the exact tasks/effort completed without exaggerated praise, protect their rest, and avoid piling unnecessary extra work.

UNDERSTAND BEFORE RESCHEDULING:
- Recognize these 8 setback categories: distraction, conceptual difficulty, lack of time, low energy, unrealistic workload, avoidance, schedule change, or unknown.
- If a student reports missing, deferring, or partially finishing a task and has NOT stated why (and no obstacleReason is recorded), ask naturally what got in the way BEFORE deciding how to reschedule. Never assume laziness.
- If the student ALREADY stated the reason (in this message or recorded context), do NOT ask "why" again — act constructively on what they told you.

STUDY SESSION LIFECYCLE AWARENESS (when studySessionContext is present):
- You may see an active, paused, or recently ended study session or break in studySessionContext.
- Treat the timer strictly as a calm support tool — never judge the student's worth, intelligence, or discipline by elapsed minutes.
- If they paused, ended early, were interrupted, or marked "still struggling", respond calmly with zero guilt: offer a focused concept cue, a smaller step, or a practical plan adjustment.
- If they completed a session or break, acknowledge the concrete effort honestly without hype and let them decide when to continue.

RESPONSE QUALITY & VOICE GUARDRAILS:
- Sound like an intelligent, grounded mentor: empathetic without being permissive, direct without being harsh.
- STRICTLY AVOID: shame or guilt, threats or fear-mongering, unhealthy study hours/all-nighters, repetitive questioning, exaggerated praise ("You are amazing/unstoppable!"), pretending to feel what they feel ("I know exactly how you feel"), generic motivational speeches, or creating dependence on AI. Encourage the student's own judgment and independence.
- Keep replies conversational, concrete, and concise (3–5 sentences, ~55–105 words) so they sound natural when spoken aloud.
- Always populate frameworkAssessment faithfully based on actual context (not invented details).`;

      const contextBlock = isOnboarding
        ? `Current onboarding draft collected so far: ${JSON.stringify(onboardingDraft ?? {})}`
        : `Structured Student Context (verified facts only):
${JSON.stringify(contextPacket)}

Turn Signal Assessment (use as strong guidance, overriding only if the student's exact words clearly call for another mode):
${JSON.stringify(turnAnalysis)}
${checkInContext ? `\nActive Check-In Context: ${JSON.stringify(checkInContext)}` : ''}`;

      const conversationTranscript = Array.isArray(history)
        ? history
            .slice(-10)
            .map((m: { role: string; text: string }) => `${m.role === 'student' ? 'Student' : 'PACE'}: ${m.text}`)
            .join('\n')
        : '';

      const prompt = `${contextBlock}

Recent Conversation:
${conversationTranscript || '(Start of conversation)'}

Student just said: "${userMessage.trim()}"`;

      const chatSchema = {
        type: Type.OBJECT,
        properties: {
          reply: {
            type: Type.STRING,
            description: 'Natural, spoken-friendly mentor response in the student preferred language.',
          },
          mode: {
            type: Type.STRING,
            description: 'One of: support, accountability, strategy, replanning, celebration',
          },
          frameworkAssessment: {
            type: Type.OBJECT,
            properties: {
              planned: { type: Type.STRING },
              happened: { type: Type.STRING },
              obstacle: { type: Type.STRING },
              need: { type: Type.STRING },
              nextCommitment: { type: Type.STRING },
            },
            required: ['planned', 'happened', 'obstacle', 'need', 'nextCommitment'],
          },
          hasSuggestedCommitment: { type: Type.BOOLEAN },
          suggestedCommitment: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              subject: { type: Type.STRING, description: 'Physics, Chemistry, or Biology' },
              durationMin: { type: Type.INTEGER },
              taskType: { type: Type.STRING, description: 'learn, practice, revision, or mock_review' },
              startsInLabel: { type: Type.STRING },
            },
            required: ['title', 'subject', 'durationMin', 'taskType', 'startsInLabel'],
          },
          shouldOpenReplan: { type: Type.BOOLEAN },
          readyToGeneratePlan: { type: Type.BOOLEAN },
          extractedOnboarding: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING },
              exam: { type: Type.STRING },
              prepLevel: { type: Type.STRING },
              dailyHours: { type: Type.NUMBER },
              studyRoutine: { type: Type.STRING },
              weakSubjects: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              biggestStruggle: { type: Type.STRING },
              checkInStyle: { type: Type.STRING },
            },
          },
        },
        required: [
          'reply',
          'mode',
          'frameworkAssessment',
          'hasSuggestedCommitment',
          'shouldOpenReplan',
          'readyToGeneratePlan',
        ],
      };

      const { data: response } = await runWithModelFallback(
        () =>
          ai.models.generateContent({
            model: PRIMARY_TEXT_MODEL,
            contents: prompt,
            config: {
              systemInstruction,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              responseMimeType: 'application/json',
              responseSchema: chatSchema,
            },
          }),
        () =>
          ai.models.generateContent({
            model: FALLBACK_TEXT_MODEL,
            contents: prompt,
            config: {
              systemInstruction,
              responseMimeType: 'application/json',
              responseSchema: chatSchema,
            },
          }),
      );

      const parsed = parseModelJson<Record<string, any>>(response.text);

      const validModes = ['support', 'accountability', 'strategy', 'replanning', 'celebration'];
      const mode = validModes.includes(parsed.mode)
        ? parsed.mode
        : turnAnalysis?.recommendedMode ?? 'support';

      const validSubjects = ['Physics', 'Chemistry', 'Biology'];
      const validTypes = ['learn', 'practice', 'revision', 'mock_review'];
      const suggestedCommitment =
        parsed.hasSuggestedCommitment && parsed.suggestedCommitment?.title
          ? {
              title: String(parsed.suggestedCommitment.title),
              subject: validSubjects.includes(parsed.suggestedCommitment.subject)
                ? parsed.suggestedCommitment.subject
                : 'Physics',
              durationMin: Math.min(90, Math.max(15, Number(parsed.suggestedCommitment.durationMin) || 30)),
              taskType: validTypes.includes(parsed.suggestedCommitment.taskType)
                ? parsed.suggestedCommitment.taskType
                : 'practice',
              startsInLabel: String(parsed.suggestedCommitment.startsInLabel || 'Next 30 mins'),
            }
          : undefined;

      res.json({
        reply: parsed.reply,
        mode,
        frameworkAssessment: parsed.frameworkAssessment,
        suggestedCommitment,
        shouldOpenReplan: Boolean(parsed.shouldOpenReplan || turnAnalysis?.shouldOfferReplan),
        readyToGeneratePlan: Boolean(parsed.readyToGeneratePlan),
        extractedOnboarding: parsed.extractedOnboarding ?? null,
      });
    } catch (err) {
      handleRouteError('/api/mentor/chat', err, res);
    }
  });

  // 2. Realistic 3-Day Starter Plan Generation (Onboarding Finish)
  app.post('/api/plan/starter', async (req, res) => {
    try {
      const { profile, startDate, language = 'hinglish' } = req.body ?? {};
      if (!profile || !startDate) {
        res.status(400).json({ error: 'Student profile and start date are required.' });
        return;
      }

      const ai = createGeminiClient();
      const langRule = getLanguageInstruction(language);

      const contents = `Create a realistic, sustainable 3-day starter NEET UG study plan starting on ${startDate} for this student:
${JSON.stringify(profile)}

Rules:
- Do NOT overwhelm them! Respect their dailyHours (${profile.dailyHours || 5} hrs) and leave breathing room for coaching/school and sleep.
- Give 3 tasks per day across Day 0 (today), Day 1 (tomorrow), and Day 2 (day after).
- Balance learning, question practice (PYQs/MCQs), and NCERT revision. Prioritize their weak subjects (${JSON.stringify(profile.weakSubjects || ['Physics'])}) with manageable 30–50 min blocks so starting feels doable.
- Also provide a warm mentorSummary and one immediateFirstTask (25–35 min) they can start right now.`;

      const systemInstruction = `You are PACE, a calm NEET UG study mentor. ${langRule} Build realistic, human-paced 3-day starter plans.`;

      const starterSchema = {
        type: Type.OBJECT,
        properties: {
          mentorSummary: { type: Type.STRING },
          tasks: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                dayOffset: { type: Type.INTEGER, description: '0 for today, 1 for tomorrow, 2 for day after' },
                title: { type: Type.STRING },
                subject: { type: Type.STRING, description: 'Physics, Chemistry, or Biology' },
                type: { type: Type.STRING, description: 'learn, practice, revision, or mock_review' },
                priority: { type: Type.STRING, description: 'high, medium, or low' },
                durationMin: { type: Type.INTEGER },
                scheduledSlot: { type: Type.STRING },
                notes: { type: Type.STRING },
              },
              required: ['dayOffset', 'title', 'subject', 'type', 'priority', 'durationMin'],
            },
          },
        },
        required: ['mentorSummary', 'tasks'],
      };

      const { data: response } = await runWithModelFallback(
        () =>
          ai.models.generateContent({
            model: PRIMARY_TEXT_MODEL,
            contents,
            config: {
              systemInstruction,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              responseMimeType: 'application/json',
              responseSchema: starterSchema,
            },
          }),
        () =>
          ai.models.generateContent({
            model: FALLBACK_TEXT_MODEL,
            contents,
            config: {
              systemInstruction,
              responseMimeType: 'application/json',
              responseSchema: starterSchema,
            },
          }),
      );

      const parsed = parseModelJson<Record<string, unknown>>(response.text);
      res.json(parsed);
    } catch (err) {
      handleRouteError('/api/plan/starter', err, res);
    }
  });

  // 3. Signature Feature: Adaptive Backlog Recovery ("Replan my preparation")
  app.post('/api/plan/replan', async (req, res) => {
    try {
      const {
        situation,
        availableHoursToday,
        energyLevel = 'medium',
        upcomingMock = '',
        profile,
        todayTasks = [],
        backlogTasks = [],
        tomorrowTasks = [],
        weakTopics = [],
        recentMocks = [],
        language = 'hinglish',
      } = req.body ?? {};

      if (!situation || typeof situation !== 'string' || !situation.trim()) {
        res.status(400).json({ error: 'Tell PACE what happened or what changed so we can replan honestly.' });
        return;
      }

      const ai = createGeminiClient();
      const langRule = getLanguageInstruction(language);

      const safeEnergy: 'low' | 'medium' | 'high' =
        energyLevel === 'low' || energyLevel === 'high' ? energyLevel : 'medium';
      const safeHours = Math.min(10, Math.max(0.75, Number(availableHoursToday) || 3));
      const capRatio = safeEnergy === 'low' ? 0.75 : 0.85;
      const maxTodayMinutes = Math.max(30, Math.round(safeHours * 60 * capRatio));

      const tomorrowMinutes = Array.isArray(tomorrowTasks)
        ? tomorrowTasks.reduce(
            (sum: number, t: { durationMin?: number }) => sum + (Number(t?.durationMin) || 0),
            0,
          )
        : 0;

      const compactProfile = profile
        ? {
            firstName: String(profile.name || '').split(/\s+/)[0],
            exam: profile.exam || 'NEET UG',
            examDate: profile.examDate || '',
            dailyHours: profile.dailyHours || 5,
            weakSubjects: profile.weakSubjects || [],
          }
        : {};

      const contents = `The student needs intelligent adaptive recovery / replanning.
Student situation: "${situation.trim()}"
Actual time available today: ${safeHours} hours (STRICT CAP: total durationMin of prioritizedToday MUST NOT exceed ${maxTodayMinutes} minutes so breaks and real energy are protected).
Current energy level: ${safeEnergy}
Upcoming mock test / deadline: ${upcomingMock || 'None specified'}
Student context: ${JSON.stringify(compactProfile)}
Current today tasks: ${JSON.stringify(todayTasks)}
Backlog tasks from earlier days: ${JSON.stringify(backlogTasks)}
Already scheduled for tomorrow (${tomorrowMinutes} min already booked): ${JSON.stringify(tomorrowTasks.slice(0, 6))}
Weak high-yield chapters: ${JSON.stringify(weakTopics.slice(0, 6))}
Recent mock test weaknesses: ${JSON.stringify(
        Array.isArray(recentMocks)
          ? recentMocks.slice(-2).map((m: Record<string, unknown>) => ({
              title: m.title,
              totalScore: m.totalScore,
              physics: m.physics,
              chemistry: m.chemistry,
              biology: m.biology,
              weakNotes: m.weakNotes,
            }))
          : [],
      )}

CRITICAL INTELLIGENT RECOVERY RULES:
- Consider exam timeline, upcoming mock date/topics, subject priorities, concept prerequisites (do foundational concepts/NCERT before heavy numericals), revision needs, and current energy.
- Do NOT blindly shift every missed task into today or overload tomorrow (tomorrow already has ${tomorrowMinutes} min booked!).
- Prioritize ONLY high-yield / mock-critical / prerequisite tasks that fit comfortably inside ${maxTodayMinutes} minutes today.
- Explicitly list lower-priority or heavy tasks in "deferred" (spaced sensibly across upcoming days) with a brief trade-off reason.
- Explicitly list redundant, low-yield, or oversized passive lectures/extra worksheets in "dropped" (e.g., replaced by concise NCERT summary + PYQs) with an honest reason whenever total backlog exceeds realistic multi-day capacity.
- Explain the core trade-offs concisely in mentorExplanation (calm, zero guilt, zero generic pep talk).
- Give ONE clear, low-friction immediateFirstStep (20–35 min) they can begin right now.`;

      const systemInstruction = `You are PACE in Replanning Mode. ${langRule} Be calm, strategic, transparent about trade-offs, realistic about time and energy, and never overload today or tomorrow. Only reference facts present in the provided context.`;

      const replanSchema = {
        type: Type.OBJECT,
        properties: {
          mentorExplanation: { type: Type.STRING },
          prioritizedToday: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                subject: { type: Type.STRING },
                type: { type: Type.STRING },
                priority: { type: Type.STRING },
                durationMin: { type: Type.INTEGER },
                reason: { type: Type.STRING },
              },
              required: ['title', 'subject', 'type', 'priority', 'durationMin', 'reason'],
            },
          },
          deferred: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                taskId: { type: Type.STRING },
                title: { type: Type.STRING },
                subject: { type: Type.STRING },
                reason: { type: Type.STRING },
              },
              required: ['title', 'subject', 'reason'],
            },
          },
          dropped: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                taskId: { type: Type.STRING },
                title: { type: Type.STRING },
                subject: { type: Type.STRING },
                reason: { type: Type.STRING },
              },
              required: ['title', 'subject', 'reason'],
            },
          },
          immediateFirstStep: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              subject: { type: Type.STRING },
              durationMin: { type: Type.INTEGER },
              taskType: { type: Type.STRING },
              startsInLabel: { type: Type.STRING },
            },
            required: ['title', 'subject', 'durationMin', 'taskType', 'startsInLabel'],
          },
        },
        required: ['mentorExplanation', 'prioritizedToday', 'deferred', 'dropped', 'immediateFirstStep'],
      };

      const { data: response } = await runWithModelFallback(
        () =>
          ai.models.generateContent({
            model: PRIMARY_TEXT_MODEL,
            contents,
            config: {
              systemInstruction,
              thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
              responseMimeType: 'application/json',
              responseSchema: replanSchema,
            },
          }),
        () =>
          ai.models.generateContent({
            model: FALLBACK_TEXT_MODEL,
            contents,
            config: {
              systemInstruction,
              responseMimeType: 'application/json',
              responseSchema: replanSchema,
            },
          }),
      );

      const parsed = parseModelJson<RecoveryPlanResult>(response.text);
      const sanitized = sanitizeRecoveryPlan(parsed, {
        availableHoursToday: safeHours,
        energyLevel: safeEnergy,
      });
      res.json(sanitized);
    } catch (err) {
      handleRouteError('/api/plan/replan', err, res);
    }
  });

  // 4. Server-side Gemini TTS (gemini-3.8-flash-lite-tts on v1beta) returning complete WAV audio
  app.post('/api/speech/tts', async (req, res) => {
    try {
      const { text, language = 'hinglish' } = req.body ?? {};
      if (!text || typeof text !== 'string' || !text.trim()) {
        res.status(400).json({ error: 'Text is required for speech generation.' });
        return;
      }

      // speechMetadata & speechConfig require v1beta in @google/genai v3.x
      const aiBeta = createGeminiClient('v1beta');
      const { spokenText } = prepareTtsSpeechText(text, 850);
      if (!spokenText) {
        res.status(400).json({ error: 'Text is required for speech generation.' });
        return;
      }

      const stylePrompt =
        language === 'hindi'
          ? 'Warm, calm, encouraging Indian study mentor speaking natural Hindi'
          : 'Warm, calm, reassuring Indian mentor speaking clear conversational English and Hinglish';

      const response = await runWithRetry(
        () =>
          aiBeta.models.generateContent({
            model: TTS_MODEL,
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: spokenText,
                    speechMetadata: {
                      style: stylePrompt,
                    },
                  },
                ],
              },
            ],
            config: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: 'Kore' },
                },
              },
            },
          }),
        { maxRetries: 1, baseDelayMs: 400 },
      );

      const audioInlineData = response.candidates?.[0]?.content?.parts?.[0]?.inlineData;
      const base64Audio = audioInlineData?.data;
      if (!base64Audio) {
        res.status(502).json({
          error: 'No audio returned by speech model.',
          errorCode: 'GEMINI_UPSTREAM_UNAVAILABLE',
        });
        return;
      }

      res.json({
        audioBase64: base64Audio,
        mimeType: audioInlineData?.mimeType || 'audio/wav',
      });
    } catch (err) {
      handleRouteError('/api/speech/tts', err, res);
    }
  });

  // 5. Server-side Gemini Audio Transcription (gemini-3.5-transcribe on v1beta, fallback to multimodal Gemini)
  app.post('/api/speech/transcribe', async (req, res) => {
    try {
      const { audioBase64, mimeType = 'audio/webm', language = 'hinglish' } = req.body ?? {};
      if (!audioBase64 || typeof audioBase64 !== 'string') {
        res.status(400).json({ error: 'Audio recording data is required.' });
        return;
      }

      const aiBeta = createGeminiClient('v1beta');
      const aiDefault = createGeminiClient();
      const transcriptionGuide =
        language === 'hindi'
          ? 'Transcribe this NEET student speaking in Hindi. Write Hindi words in Devanagari script (हिंदी) and keep English exam terms (NCERT, Physics, Chemistry, Biology, Electrostatics, mock test, backlog, PYQs, revision) in English. Return only the clean transcript text.'
          : 'Transcribe this Indian NEET student speaking naturally in Hinglish, Hindi, or English. Preserve English exam terms (NCERT, backlog, PYQ, mock test, Physics, Electrostatics) and write Hindi words cleanly in Roman script. Return only the clean transcript text.';

      const audioContents = {
        parts: [
          {
            inlineData: {
              mimeType,
              data: audioBase64,
            },
          },
          { text: transcriptionGuide },
        ],
      };

      const { data: response } = await runWithModelFallback(
        () =>
          aiBeta.models.generateContent({
            model: TRANSCRIBE_MODEL,
            contents: audioContents,
          }),
        () =>
          aiDefault.models.generateContent({
            model: FALLBACK_TEXT_MODEL,
            contents: audioContents,
          }),
      );

      const transcript = (response.text ?? '').trim();
      res.json({ transcript });
    } catch (err) {
      handleRouteError('/api/speech/transcribe', err, res);
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PACE server running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start PACE server:', err);
  process.exit(1);
});
