# PACE --- AI Preparation Mentor

## Product concept and brainstorming notes

**Working name:** PACE\
**Tagline:** Your preparation. Your pace. Your language.\
**Core idea:** A voice-first, multilingual AI preparation mentor that
helps self-paced competitive-exam aspirants plan, follow through, stay
accountable, and recover when they fall behind.

> Students don't just need a timetable. They need someone to help them
> stay on track.

------------------------------------------------------------------------

## 1. The problem

Millions of students in India prepare for competitive exams such as
NEET, UPSC, SSC, banking, and other government or entrance exams through
online coaching and self-study. They have access to lectures, notes,
test series, and study plans---but many do not have a mentor who
consistently monitors their preparation, helps them prioritize, checks
progress, and adjusts their strategy.

Students make timetables, miss targets, accumulate backlogs, struggle
with difficult topics, lose direction, and may make another timetable
instead of addressing the underlying problem. Online/self-paced
preparation often leaves the student responsible for planning,
monitoring, and correcting their own progress.

**Problem statement:** Self-paced aspirants often lack consistent,
personalized preparation guidance and accountability. When their plans
fail, they may not know how to recover or what to prioritize next.

## 2. Target user

**Initial target:** NEET aspirants who rely on online coaching or
self-paced preparation and do not have consistent one-to-one mentorship.

The broader potential audience includes UPSC, SSC, banking, other
government-job aspirants, and students preparing for entrance exams
independently. Start with one exam and a well-structured syllabus for
the prototype rather than trying to serve every exam immediately.

## 3. Why existing study-planning behavior breaks down

-   Students plan optimistically and may underestimate task duration.
-   One missed session can cause cascading backlog.
-   They may not know whether to finish old tasks or follow the current
    plan.
-   Difficult topics can be repeatedly postponed.
-   Some students spend too much time watching lectures and too little
    time practising or revising.
-   Students may struggle with distractions, inconsistent schedules, or
    low motivation.
-   A static timetable doesn't understand why a task was missed or adapt
    intelligently.
-   Students can feel alone in online preparation.

## 4. Product vision

PACE is more than a timetable generator. It is a persistent, voice-first
preparation mentor that understands a student's goal, remembers their
preparation context, makes a realistic plan, proactively checks in, asks
about setbacks, adapts their plan, and helps them take the next action.

The aim is to help students feel:

**"I am not preparing blindly anymore. Someone is keeping me
accountable---and I have responsibility for my future."**

PACE should help students build self-management skills and become more
independent over time, not make them dependent on the AI.

## 5. Core product loop

1.  **Plan:** Discuss the student's goal, syllabus, preparation level,
    available time, upcoming tests, and priorities. Create a realistic
    daily plan.
2.  **Commit:** Student agrees to specific targets and times, in their
    own words.
3.  **Check in:** PACE proactively checks in at agreed times, with
    sensible limits and quiet hours.
4.  **Understand:** Student reports progress naturally. PACE
    distinguishes completion, partial progress, difficulty, lack of
    time, distraction, schedule changes, and unknown reasons. It asks
    rather than assumes.
5.  **Adapt:** Adjust the remaining plan based on reality. Avoid blindly
    moving every missed task to tomorrow.
6.  **Follow through:** Agree on one clear next action and record the
    commitment.
7.  **Reflect:** At the end of the day/week, review progress and learn
    from patterns without shaming.

## 6. Mentor personality

The mentor should be **understanding but accountable**---neither harsh
nor endlessly permissive.

-   Be warm, respectful, calm, and nonjudgmental.
-   Avoid shaming, guilt, threats, comparisons, or unrealistic pressure.
-   Don't automatically excuse every missed target.
-   Be direct and gently challenge repeated avoidance.
-   Ask what happened before interpreting a missed task.
-   Keep plans realistic; protect sleep, breaks, and well-being.
-   Celebrate meaningful effort and follow-through, not just hours
    studied.
-   Avoid endless motivational speeches; end conversations with a
    concrete next step.

Suggested personality: **A mentor who understands you, but doesn't let
you abandon your own goals.**

## 7. Mentoring modes (AI chooses based on context)

### Support mode

Use when the student is overwhelmed, discouraged, or struggling. Help
them calm the situation, reduce the task to a manageable step, and avoid
catastrophizing.

### Accountability mode

Use when commitments are repeatedly missed or tasks are being avoided.
Recall the pattern neutrally, ask what is getting in the way, and make a
specific new commitment. Challenge without shaming.

### Strategy mode

Use when the student's approach is inefficient or not producing
progress. For example, if they report lots of lecture watching but
little question practice, help rebalance learning, practice, and
revision.

### Replanning mode

Use when the schedule, available time, backlog, or upcoming test
changes. Recalculate priorities; don't just move all incomplete tasks
forward.

### Celebration mode

Recognize meaningful progress, consistency, difficult tasks completed,
or a student returning after a setback. Keep praise specific and
authentic.

## 8. PACE's decision framework

Before responding, PACE should consider:

1.  **What was planned?** Task, priority, estimated duration, deadline,
    and student's commitment.
2.  **What happened?** Completed, partially completed, skipped,
    struggled, or schedule changed?
3.  **Why?** Lack of time, conceptual difficulty, distraction,
    unrealistic plan, fatigue, or another reason? If unknown, ask.
4.  **What is needed?** Encourage, clarify, teach/guide, break task
    down, challenge, reprioritize, reschedule, or help the student
    start.
5.  **What is the next commitment?** A specific action, duration, and
    when to do it.

Golden rule: **A missed task is a signal---not proof that the student is
lazy.** Understand first; intervene second.

## 9. Voice-first and multilingual design

Voice is the main interaction for mentoring, check-ins, explaining
setbacks, updating progress, asking "what next?", and replanning. Visual
screens support the conversation with schedules, syllabus, task status,
and progress.

PACE should: - Accept natural speech without requiring forms. - Support
code-switching (for example, Hindi-English/Hinglish in one sentence). -
Respond in the student's preferred language or natural mix. - Let
students switch languages at any point without restarting. - Recognize
common exam terms spoken in English inside regional-language sentences
(backlog, mock test, revision, NCERT, syllabus, lecture). - Make it easy
to express confusion, frustration, or personal context. - Be honest when
speech recognition or meaning is uncertain; confirm rather than silently
guess.

**Language principle:** PACE adapts to the student's language---not the
other way around.

Do not promise support for every Indian language in the initial
prototype. Start with reliable Hindi, English, and Hindi-English
code-switching; test quality and expand based on actual demand and
supported speech/translation technology.

## 10. Proactive check-ins

Proactive check-ins are important, but they must be opt-in, scheduled
around the student's preferences, and not spammy.

Examples: - Start-of-day: review priorities and agree on realistic
targets. - Mid-session or milestone: check progress at a useful time,
not constantly. - Task follow-up: ask whether a task was completed,
partially completed, or blocked. - End-of-day: reflect briefly and
adjust tomorrow. - Before a mock test: confirm readiness and plan a
sensible review afterward.

If a student repeatedly ignores check-ins, reduce frequency or ask what
schedule works. Respect quiet hours, user controls, and notification
permissions. Do not imply the app can proactively message without
platform permission or notification infrastructure.

## 11. Signature feature: Backlog recovery / "Replan my preparation"

When a student says they are falling behind, PACE should not simply
shift every missed task into the next day.

It should: - Review remaining syllabus and tasks. - Consider time
remaining, upcoming tests, priorities, dependencies, revision, and the
student's actual availability. - Ask for missing or uncertain
information. - Make trade-offs visible (what is prioritized, deferred,
or dropped and why). - Create a realistic recovery plan. - Give one
immediate starting action.

Example student: "I haven't studied for three days. I have four hours
today. What should I do?"

PACE reviews the context and reorganizes preparation, rather than
stacking three days of missed work onto today.

## 12. MVP for a hackathon

Build a focused prototype, ideally for NEET:

1.  Voice onboarding (exam, syllabus, level, time availability, goals,
    weak areas).
2.  Personalized roadmap and daily targets.
3.  Voice mentor for progress updates, difficulties, and "what should I
    do next?"
4.  A small, realistic proactive check-in flow.
5.  Adaptive replanning when tasks are missed.
6.  Progress view showing planned, completed, partial, pending, and
    revision-needed tasks.

A demo scenario: Student has missed three days, has a mock test coming,
and only four hours today. They speak to PACE; it asks one useful
clarification, visibly reprioritizes the plan, explains the trade-off,
and proposes one manageable next session.

## 13. UI concept

-   **Today:** daily mission, next task, progress, and quick voice
    entry.
-   **Talk to PACE:** voice-first conversational screen.
-   **My syllabus:** topic status (not started, learning, practice,
    revision).
-   **My progress:** weekly patterns, practice results, and areas to
    revisit.

The UI supports the mentor; it should not become the primary burden of
managing the app.

## 14. Example accountability conversation

**PACE:** "We planned to finish Electrostatics by now. How did the
session go?"

**Student:** "Honestly, I wasted two hours scrolling and now I don't
feel like studying."

**PACE:** "Okay, we lost some time, but let's not lose the whole day.
Was it distraction today, or were you avoiding Physics because the
chapter feels difficult?"

**Student:** "I think I just keep picking up my phone."

**PACE:** "Let's make starting easier. Put your phone away for the next
30 minutes and complete just the first concept. No need to think about
the whole chapter. Can you commit to that?"

The interaction is empathetic, direct, non-shaming, and ends with an
actionable commitment.

## 15. Differentiation

Study timetables and AI planners already exist. PACE should not claim
novelty simply because it generates a schedule.

Potential differentiation is the integrated experience: - Persistent
context and remembered commitments. - Proactive, user-controlled voice
check-ins. - Multilingual natural conversation and code-switching. -
Asking why a task failed before rescheduling. - Adaptive backlog
recovery rather than shifting everything forward. - Recognizing repeated
preparation patterns and suggesting a change in strategy. -
Accountability that is supportive but not permissive.

**Planning is the tool. Mentorship is the experience. Accountability is
the reason students return.**

## 16. Risks and guardrails

-   **Generic AI planner:** Build a persistent mentoring loop, not a
    one-shot timetable.
-   **Nagging:** Check-ins should be limited, user-controlled, and
    meaningful.
-   **Overly permissive mentor:** Empathy must still lead to honest
    reflection and a concrete next step.
-   **Unrealistic schedules:** Respect sleep, breaks, availability, and
    sustainable workload.
-   **Wrong assumptions:** Ask if the reason for a missed task is
    unclear.
-   **Unreliable language support:** Confirm unclear speech; test
    languages and accents before claiming support.
-   **Dependency:** Help students develop their own planning and
    reflection skills.
-   **Privacy:** Keep student data minimal, protected, and under user
    control; be transparent about what is stored.

## 17. Voice-first justification for the hackathon

Voice is not a decorative microphone or a way to dictate a timetable.
The core activity is a recurring conversation: planning, commitment,
check-in, explanation, reflection, and replanning. Speaking is
lower-friction and more natural for reporting how a student is doing,
expressing frustration, explaining obstacles, asking for guidance, and
changing a plan. The dashboard remains visual, but the mentor
interaction is voice-first.

## 18. Pitch-ready description (under 500 words)

Millions of students in India prepare for competitive exams like NEET,
UPSC, SSC and banking through online coaching and self-study. They have
lectures, notes, test series and timetables---but often, no one to guide
their preparation consistently.

They make a timetable with ambitious targets, miss a few days,
accumulate backlogs, struggle with difficult topics and lose direction
because no one regularly checks their progress. Unlike offline coaching,
online preparation leaves students largely responsible for managing,
monitoring and correcting their own progress.

**PACE is a voice-first AI study mentor that bridges this gap.** It
understands a student's exam, preparation level, available time and weak
areas, then creates a realistic study plan with daily targets. But it
doesn't stop at planning. It checks in on students, asks about
unfinished tasks, understands why they are struggling, helps them
prioritize, and adapts their preparation plan when life doesn't go as
scheduled.

Students can simply speak: "I couldn't finish today's targets," "I'm
struggling with Physics," or "What should I study next?" and PACE helps
them get back on track.

Voice makes this experience natural and accessible. Students can speak
in the language they feel comfortable with---including Hindi-English
code-switching---without filling forms or constantly reorganizing
timetables.

**Students don't just need a timetable. They need someone to help them
stay on track.**

## 19. Open questions / decisions to revisit

-   Confirm the first exam audience and syllabus scope (NEET is the
    current working choice).
-   Validate the problem with actual aspirants: how they currently plan,
    what causes backlog, what kind of check-ins they would accept.
-   Decide what counts as reliable progress evidence: self-report,
    timer/session data, practice scores, or a combination.
-   Determine check-in timing, frequency, quiet hours, and opt-out
    controls.
-   Define how PACE prioritizes syllabus, practice, revision, mock
    tests, and dependencies.
-   Choose supported voice/STT/TTS and multilingual approach after
    testing.
-   Decide what the mentor remembers, how students review/edit it, and
    how privacy is handled.
-   Design a memorable demo focused on backlog recovery rather than a
    generic timetable.

------------------------------------------------------------------------

## Product north star

**PACE helps self-paced exam aspirants turn intention into consistent
action through a multilingual, voice-first mentor that plans, checks in,
understands setbacks, adapts, and holds them accountable without shaming
them.**
