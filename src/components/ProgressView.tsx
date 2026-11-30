import React, { useMemo, useState } from 'react';
import { Mic, Plus, X } from 'lucide-react';
import {
  computeSyllabusStats,
  computeWeeklyConsistency,
  formatLocalDate,
  validateMockScoreInput,
} from '../domain/paceEngine';
import {
  computeDailySessionSummary,
  formatRecordedDuration,
} from '../domain/studySession';
import type { MockTestResult, PaceAppState, StudySessionOutcome } from '../types/pace';

const OUTCOME_LABEL: Record<StudySessionOutcome, { label: string; color: string }> = {
  finished: { label: 'Finished', color: 'text-[#2D7A56]' },
  partial: { label: 'Partially done', color: 'text-[#9A5508]' },
  struggling: { label: 'Still struggling', color: 'text-[#4355D6]' },
  interrupted: { label: 'Interrupted', color: 'text-[#5A6070]' },
};

interface ProgressViewProps {
  state: PaceAppState;
  onAddMockTest: (mock: Omit<MockTestResult, 'id' | 'totalScore'>) => void;
  onAskPace: (prompt: string) => void;
}

export const ProgressView: React.FC<ProgressViewProps> = ({
  state,
  onAddMockTest,
  onAskPace,
}) => {
  const todayStr = formatLocalDate(new Date());
  const report = useMemo(
    () => computeWeeklyConsistency(state.tasks, state.mockTests, todayStr),
    [state.tasks, state.mockTests, todayStr],
  );
  const syllabusStats = useMemo(
    () => computeSyllabusStats(state.syllabus),
    [state.syllabus],
  );
  const todaySessions = useMemo(
    () => computeDailySessionSummary(state.sessionHistory, todayStr),
    [state.sessionHistory, todayStr],
  );
  const recentSessionRecords = useMemo(
    () => state.sessionHistory.filter((r) => r.status !== 'cancelled').slice(0, 12),
    [state.sessionHistory],
  );

  const [showMockForm, setShowMockForm] = useState(false);
  const [mockTitle, setMockTitle] = useState('');
  const [mockDate, setMockDate] = useState(todayStr);
  const [physicsInput, setPhysicsInput] = useState('120');
  const [chemistryInput, setChemistryInput] = useState('140');
  const [biologyInput, setBiologyInput] = useState('300');
  const [weakNotes, setWeakNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const totalStudiedTypeMin =
    report.typeBreakdown.learn +
    report.typeBreakdown.practice +
    report.typeBreakdown.revision +
    report.typeBreakdown.mock_review;

  const sortedMocks = useMemo(
    () => [...state.mockTests].sort((a, b) => a.date.localeCompare(b.date)),
    [state.mockTests],
  );

  const parsedPhy = physicsInput.trim() === '' ? Number.NaN : Number(physicsInput);
  const parsedChem = chemistryInput.trim() === '' ? Number.NaN : Number(chemistryInput);
  const parsedBio = biologyInput.trim() === '' ? Number.NaN : Number(biologyInput);
  const previewTotal =
    Number.isFinite(parsedPhy) && Number.isFinite(parsedChem) && Number.isFinite(parsedBio)
      ? parsedPhy + parsedChem + parsedBio
      : null;

  const handleSaveMock = (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateMockScoreInput({
      title: mockTitle,
      physics: parsedPhy,
      chemistry: parsedChem,
      biology: parsedBio,
    });
    if (!validation.valid) {
      setFormError(validation.error ?? 'Check your mock test scores.');
      return;
    }

    onAddMockTest({
      title: mockTitle.trim(),
      date: mockDate || todayStr,
      physics: parsedPhy,
      chemistry: parsedChem,
      biology: parsedBio,
      weakNotes: weakNotes.trim() || undefined,
    });
    setMockTitle('');
    setWeakNotes('');
    setFormError(null);
    setShowMockForm(false);
  };

  return (
    <div className="mx-auto max-w-6xl px-4 pb-28 pt-5 sm:px-6 md:pb-12 md:pt-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#1E2554] sm:text-3xl">
            Progress & patterns
          </h1>
          <p className="mt-1 text-sm text-[#5A6070]">
            Honest visibility into consistency, practice balance, mock test growth, and chapters to revisit.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowMockForm((prev) => !prev)}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#4355D6] px-4 py-2 text-sm font-semibold text-white hover:bg-[#3746BC] self-start sm:self-auto"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Log mock score</span>
        </button>
      </div>

      {/* Add Mock Score Form */}
      {showMockForm && (
        <form
          onSubmit={handleSaveMock}
          aria-label="Log a NEET mock test score"
          className="mt-6 rounded-3xl border border-[#D4DAFA] bg-white p-5 sm:p-6"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-[#1E2554]">
              Log NEET mock test (out of 720)
            </h2>
            <button
              type="button"
              onClick={() => setShowMockForm(false)}
              aria-label="Close mock test form"
              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-[#5A6070] hover:bg-[#F8F7F4]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="sm:col-span-2">
              <label htmlFor="mock-title" className="block text-xs font-medium text-[#454B59]">
                Test name
              </label>
              <input
                id="mock-title"
                type="text"
                value={mockTitle}
                onChange={(e) => setMockTitle(e.target.value)}
                placeholder="e.g., Part Test 04 — Optics & Organic"
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#DDDAD2] bg-[#FAF9F6] px-3.5 text-sm focus:border-[#4355D6] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="mock-phy" className="block text-xs font-medium text-[#454B59]">
                Physics (/180)
              </label>
                <input
                id="mock-phy"
                type="number"
                min={-45}
                max={180}
                value={physicsInput}
                onChange={(e) => setPhysicsInput(e.target.value)}
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#DDDAD2] bg-[#FAF9F6] px-3 text-sm tabular-nums focus:border-[#4355D6] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="mock-chem" className="block text-xs font-medium text-[#454B59]">
                Chemistry (/180)
              </label>
              <input
                id="mock-chem"
                type="number"
                min={-45}
                max={180}
                value={chemistryInput}
                onChange={(e) => setChemistryInput(e.target.value)}
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#DDDAD2] bg-[#FAF9F6] px-3 text-sm tabular-nums focus:border-[#4355D6] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="mock-bio" className="block text-xs font-medium text-[#454B59]">
                Biology (/360)
              </label>
              <input
                id="mock-bio"
                type="number"
                min={-90}
                max={360}
                value={biologyInput}
                onChange={(e) => setBiologyInput(e.target.value)}
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#DDDAD2] bg-[#FAF9F6] px-3 text-sm tabular-nums focus:border-[#4355D6] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="mock-date" className="block text-xs font-medium text-[#454B59]">
                Test date
              </label>
              <input
                id="mock-date"
                type="date"
                value={mockDate}
                onChange={(e) => setMockDate(e.target.value)}
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#DDDAD2] bg-[#FAF9F6] px-3 text-sm tabular-nums focus:border-[#4355D6] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-4">
              <label htmlFor="mock-notes" className="block text-xs font-medium text-[#454B59]">
                What caused lost marks? (optional)
              </label>
              <input
                id="mock-notes"
                type="text"
                value={weakNotes}
                onChange={(e) => setWeakNotes(e.target.value)}
                placeholder="e.g., Silly sign mistakes in Electrostatics, ran out of time in Organic"
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#DDDAD2] bg-[#FAF9F6] px-3.5 text-sm focus:border-[#4355D6] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          {formError && (
            <p role="alert" className="mt-3 text-xs font-medium text-[#B83B4B]">
              {formError}
            </p>
          )}

          <div className="mt-5 flex items-center justify-between">
            <span className="font-mono text-sm font-semibold text-[#1E2554] tabular-nums">
              Total: {previewTotal !== null ? `${previewTotal} / 720` : '— / 720'}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowMockForm(false)}
                className="min-h-[44px] rounded-xl border border-[#DDDAD2] px-4 text-sm font-medium text-[#454B59]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[44px] rounded-xl bg-[#4355D6] px-5 text-sm font-semibold text-white hover:bg-[#3746BC]"
              >
                Save score
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Calm Top KPI Row (4-Column Full-Width Strip) */}
      <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-3xl border border-[#E7E5E0] bg-white p-5">
          <p className="text-xs text-[#646A7A]">Active days (7d)</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#1E2554] tabular-nums">
            {report.activeDaysCount} / 7
          </p>
          <p className="mt-1 text-xs text-[#5A6070]">Steady rhythm beats burnout</p>
        </div>

        <div className="rounded-3xl border border-[#E7E5E0] bg-white p-5">
          <p className="text-xs text-[#646A7A]">Completed tasks (7d)</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#1E2554] tabular-nums">
            {report.completedTasksCount}
          </p>
          <p className="mt-1 text-xs text-[#5A6070] tabular-nums">
            {report.partialTasksCount} partial · {report.pendingTasksCount} pending
          </p>
        </div>

        <div className="rounded-3xl border border-[#E7E5E0] bg-white p-5">
          <p className="text-xs text-[#646A7A]">Latest mock score</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#1E2554] tabular-nums">
            {report.latestMockScore !== null ? `${report.latestMockScore}/720` : '—'}
          </p>
          <p className="mt-1 text-xs text-[#5A6070] tabular-nums">
            {report.mockDelta !== null
              ? `${report.mockDelta >= 0 ? '+' : ''}${report.mockDelta} vs previous test`
              : 'Log a test to track trend'}
          </p>
        </div>

        <div className="rounded-3xl border border-[#E7E5E0] bg-white p-5">
          <p className="text-xs text-[#646A7A]">Chapters flagged weak</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#1E2554] tabular-nums">
            {syllabusStats.weakTopics.length}
          </p>
          <p className="mt-1 text-xs text-[#5A6070] tabular-nums">
            {syllabusStats.overallPercent}% syllabus coverage
          </p>
        </div>
      </div>

      {/* Main Analytics Grid */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: 7-Day Consistency + Study Balance */}
        <div className="space-y-6 lg:col-span-7">
          <section
            aria-label="Weekly consistency chart"
            className="rounded-3xl border border-[#E7E5E0] bg-white p-5 sm:p-6"
          >
            <h2 className="font-display text-base font-semibold text-[#1A1D26]">
              7-day study rhythm
            </h2>
            <p className="mt-1 text-xs text-[#646A7A]">
              Minutes completed each day relative to what you planned.
            </p>

            <div className="mt-6 grid grid-cols-7 items-end gap-2 sm:gap-3" style={{ height: '164px' }}>
              {report.days.map((day) => {
                const barHeight = Math.max(8, Math.round(day.ratio * 116));
                return (
                  <div key={day.date} className="flex flex-col items-center justify-end gap-2 h-full">
                    <span className="font-mono text-[11px] text-[#646A7A] tabular-nums">
                      {day.completedMin > 0 ? `${day.completedMin}m` : '—'}
                    </span>
                    <div className="flex w-full max-w-[36px] flex-1 items-end rounded-xl bg-[#F4F3EF] p-1">
                      <div
                        className={`w-full rounded-lg transition-all duration-300 ${
                          day.completedMin > 0 ? 'bg-[#4355D6]' : 'bg-[#DDDAD2]'
                        }`}
                        style={{ height: `${barHeight}px` }}
                      />
                    </div>
                    <span className="text-xs font-medium text-[#454B59]">
                      {day.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Study Balance (Strategy Check) */}
          <section
            aria-label="Study method balance"
            className="rounded-3xl border border-[#E7E5E0] bg-white p-5 sm:p-6"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-semibold text-[#1A1D26]">
                  Learning vs. Practice & Revision balance
                </h2>
                <p className="mt-1 text-xs text-[#646A7A]">
                  NEET rank improves fastest when lectures are paired with PYQs and NCERT revision.
                </p>
              </div>
            </div>

            {totalStudiedTypeMin === 0 ? (
              <p className="mt-4 text-sm text-[#5A6070]">
                Complete or mark a few sessions partial to see your study method split.
              </p>
            ) : (
              <div className="mt-5 space-y-3">
                {(
                  [
                    { key: 'learn', label: 'Lectures & Learning', color: 'bg-[#1E2554]' },
                    { key: 'practice', label: 'Question Practice (PYQs / MCQs)', color: 'bg-[#4355D6]' },
                    { key: 'revision', label: 'NCERT & Notes Revision', color: 'bg-[#2D7A56]' },
                    { key: 'mock_review', label: 'Mock Test Analysis', color: 'bg-[#B4690E]' },
                  ] as const
                ).map((row) => {
                  const mins = report.typeBreakdown[row.key];
                  const pct = Math.round((mins / totalStudiedTypeMin) * 100);
                  return (
                    <div key={row.key}>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-[#1A1D26]">{row.label}</span>
                        <span className="font-mono text-[#5A6070] tabular-nums">
                          {mins} min · {pct}%
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#F1EFE9]">
                        <div
                          className={`h-full rounded-full ${row.color}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {report.lectureHeavyWarning && (
              <div className="mt-4 rounded-2xl border border-[#EED9B8] bg-[#FEF9EE] p-4">
                <p className="text-xs font-semibold text-[#9A5508]">
                  Strategy check from PACE
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[#454B59]">
                  Most of your recent time went into watching lectures. Consider swapping one lecture block for 25 timed PYQs.
                </p>
                <button
                  type="button"
                  onClick={() =>
                    onAskPace(
                      'Mera zyada time lectures dekhne mein ja raha hai aur PYQ practice kam ho rahi hai. Strategy fix karo.',
                    )
                  }
                  className="mt-2.5 text-xs font-semibold text-[#4355D6] hover:underline"
                >
                  Rebalance with PACE
                </button>
              </div>
            )}
          </section>

          {/* Recorded Study Sessions (Honest recorded time — zero scores/streaks) */}
          <section
            aria-label="Recorded study session history"
            data-testid="session-history-section"
            className="rounded-3xl border border-[#E7E5E0] bg-white p-5 sm:p-6"
          >
            <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
              <div>
                <h2 className="font-display text-base font-semibold text-[#1A1D26]">
                  Recorded study sessions
                </h2>
                <p className="mt-0.5 text-xs text-[#646A7A]">
                  Recorded session time only — not an attention score or ranking.
                </p>
              </div>
              <p
                data-testid="progress-today-recorded-time"
                className="font-mono text-xs font-semibold text-[#1E2554] tabular-nums"
              >
                Today: {formatRecordedDuration(todaySessions.recordedSeconds)} ·{' '}
                {todaySessions.sessionCount} session{todaySessions.sessionCount === 1 ? '' : 's'}
              </p>
            </div>

            {recentSessionRecords.length === 0 ? (
              <p className="mt-4 text-sm text-[#5A6070]">
                No completed study sessions recorded yet. Start a focused block from Today’s mission or Study Plan whenever you’re ready.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-[#EFECE6]">
                {recentSessionRecords.map((rec) => {
                  const outcomeInfo = rec.outcome ? OUTCOME_LABEL[rec.outcome] : null;
                  return (
                    <li
                      key={rec.id}
                      data-testid="session-history-item"
                      className="py-3.5"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#1A1D26]">
                            {rec.taskTitle || rec.topic}
                          </p>
                          <p className="mt-0.5 text-xs text-[#5A6070] tabular-nums">
                            <span>{rec.date}</span>
                            {rec.subject && (
                              <>
                                <span aria-hidden="true"> · </span>
                                <span>{rec.subject}</span>
                              </>
                            )}
                            <span aria-hidden="true"> · </span>
                            <span>
                              Recorded {formatRecordedDuration(rec.actualStudySec)} of{' '}
                              {formatRecordedDuration(rec.plannedDurationSec)}
                            </span>
                            {rec.status === 'ended_early' && (
                              <>
                                <span aria-hidden="true"> · </span>
                                <span>Ended early</span>
                              </>
                            )}
                          </p>
                          {rec.reflection && (
                            <p className="mt-1 text-xs leading-relaxed text-[#646A7A]">
                              Note: {rec.reflection}
                            </p>
                          )}
                        </div>
                        {outcomeInfo && (
                          <span
                            className={`shrink-0 text-xs font-semibold ${outcomeInfo.color}`}
                          >
                            {outcomeInfo.label}
                          </span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>

        {/* Right: Mock Test Scores + Weak Areas to Revisit */}
        <div className="space-y-6 lg:col-span-5">
          <section
            aria-label="Mock test trend"
            className="rounded-3xl border border-[#E7E5E0] bg-white p-5 sm:p-6"
          >
            <h2 className="font-display text-base font-semibold text-[#1A1D26]">
              Mock test trajectory
            </h2>

            {sortedMocks.length === 0 ? (
              <p className="mt-4 text-sm text-[#5A6070]">
                No mock tests logged yet. Add your latest part-test or full-syllabus test to help PACE prioritize weak chapters.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-[#EFECE6]">
                {sortedMocks.map((mock) => (
                  <li key={mock.id} className="py-3.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-sm font-semibold text-[#1A1D26]">{mock.title}</p>
                      <span className="font-mono text-sm font-bold text-[#1E2554] tabular-nums shrink-0">
                        {mock.totalScore} / 720
                      </span>
                    </div>
                    <p className="mt-1 font-mono text-xs text-[#5A6070] tabular-nums">
                      P {mock.physics} · C {mock.chemistry} · B {mock.biology} · {mock.date}
                    </p>
                    {mock.weakNotes && (
                      <p className="mt-1 text-xs leading-relaxed text-[#646A7A]">
                        {mock.weakNotes}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section
            aria-label="Weak areas to revisit"
            className="rounded-3xl border border-[#E7E5E0] bg-white p-5 sm:p-6"
          >
            <h2 className="font-display text-base font-semibold text-[#1A1D26]">
              Weak areas to revisit
            </h2>
            <p className="mt-1 text-xs text-[#646A7A]">
              PACE remembers these chapters when building your recovery plans.
            </p>

            {syllabusStats.weakTopics.length === 0 ? (
              <p className="mt-4 text-sm text-[#5A6070]">
                No chapters flagged weak right now. Flag any tricky chapter in Syllabus so PACE keeps an eye on it.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-[#EFECE6]">
                {syllabusStats.weakTopics.map((topic) => (
                  <li
                    key={topic.id}
                    className="flex items-center justify-between gap-3 py-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-[#1A1D26]">
                        {topic.chapter}
                      </p>
                      <p className="text-xs text-[#646A7A]">
                        {topic.subject} · {topic.status.replace('_', ' ')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onAskPace(
                          `Mujhe ${topic.chapter} (${topic.subject}) weak lag raha hai. Give me one 30-min starting strategy.`,
                        )
                      }
                      aria-label={`Get PACE strategy for ${topic.chapter}`}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-[#E2DFD7] px-3 text-xs font-medium text-[#4355D6] hover:bg-[#EEF0FD]/50 shrink-0"
                    >
                      <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Tackle</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
