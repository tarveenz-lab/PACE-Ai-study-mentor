import React, { useEffect, useRef, useState } from 'react';
import { Check, RefreshCw, X } from 'lucide-react';
import { addDays, formatLocalDate, getBacklogTasks } from '../domain/paceEngine';
import { generateRecoveryPlan } from '../services/paceApi';
import type { PaceAppState, RecoveryPlanResult } from '../types/pace';

interface ReplanModalProps {
  open: boolean;
  state: PaceAppState;
  onClose: () => void;
  onApplyRecovery: (recovery: RecoveryPlanResult) => void;
}

const PRESET_SCENARIOS = [
  'I have not studied for three days, have a NEET part-test on Sunday, and only 4 hours today.',
  'School and coaching ran late; I only have 2.5 hours tonight and low energy.',
  'Electrostatics and Ionic Equilibrium backlogs piled up and I feel overwhelmed.',
];

export const ReplanModal: React.FC<ReplanModalProps> = ({
  open,
  state,
  onClose,
  onApplyRecovery,
}) => {
  const [situation, setSituation] = useState(PRESET_SCENARIOS[0]);
  const [availableHours, setAvailableHours] = useState(4);
  const [energy, setEnergy] = useState<'low' | 'medium' | 'high'>('medium');
  const [upcomingMock, setUpcomingMock] = useState('Sunday NEET Part Test (Physics + Bio)');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [proposal, setProposal] = useState<RecoveryPlanResult | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) {
      setProposal(null);
      setError(null);
      return;
    }
    setError(null);
    dialogRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) {
        e.preventDefault();
        onCloseRef.current();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [open, loading]);

  if (!open) return null;

  const todayStr = formatLocalDate(new Date());
  const tomorrowStr = addDays(todayStr, 1);
  const todayTasks = state.tasks.filter((t) => t.date === todayStr);
  const tomorrowTasks = state.tasks.filter(
    (t) => t.date === tomorrowStr && t.status !== 'completed',
  );
  const backlogTasks = getBacklogTasks(state.tasks, todayStr);
  const weakTopics = state.syllabus.filter((t) => t.isWeak);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!situation.trim()) {
      setError('Tell PACE briefly what happened or changed today.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const result = await generateRecoveryPlan({
        situation: situation.trim(),
        availableHoursToday: availableHours,
        energyLevel: energy,
        upcomingMock: upcomingMock.trim(),
        profile: state.profile,
        todayTasks,
        backlogTasks,
        tomorrowTasks,
        weakTopics,
        recentMocks: state.mockTests,
        language: state.profile.language,
      });
      setProposal(result);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not generate recovery plan right now.',
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="replan-dialog-title"
      ref={dialogRef}
      tabIndex={-1}
      onClick={(e) => {
        if (e.target === e.currentTarget && !loading) {
          onClose();
        }
      }}
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#1A1D26]/45 backdrop-blur-xs focus:outline-none sm:items-center sm:p-4"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl bg-white shadow-xl sm:rounded-3xl">
        {/* Grab handle on mobile */}
        <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-[#DDDAD2] sm:hidden" aria-hidden="true" />

        <div className="flex items-center justify-between border-b border-[#EFECE6] px-5 py-4 sm:px-6">
          <div>
            <h2
              id="replan-dialog-title"
              className="font-display text-lg font-bold text-[#1E2554]"
            >
              Replan my preparation
            </h2>
            <p className="text-xs text-[#646A7A]">
              Smart backlog recovery — prioritize what counts, defer or drop the rest honestly.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close replan dialog"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#5A6070] hover:bg-[#F8F7F4]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          {!proposal ? (
            <form onSubmit={(e) => void handleGenerate(e)} className="space-y-4">
              <div>
                <span className="block text-xs font-medium text-[#5A6070]">
                  Quick scenarios
                </span>
                <div className="mt-2 flex flex-col gap-1.5">
                  {PRESET_SCENARIOS.map((preset, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setSituation(preset)}
                      className={`rounded-xl border px-3 py-2 text-left text-xs leading-relaxed transition-colors ${
                        situation === preset
                          ? 'border-[#4355D6] bg-[#EEF0FD]/60 text-[#1E2554]'
                          : 'border-[#E7E5E0] bg-[#FAF9F6] text-[#454B59] hover:bg-white'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label
                  htmlFor="replan-situation"
                  className="block text-xs font-medium text-[#454B59]"
                >
                  What happened or changed?
                </label>
                <textarea
                  id="replan-situation"
                  rows={3}
                  value={situation}
                  onChange={(e) => setSituation(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-[#DDDAD2] bg-[#FAF9F6] p-3 text-sm text-[#1A1D26] focus:border-[#4355D6] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="replan-hours"
                    className="block text-xs font-medium text-[#454B59]"
                  >
                    Real hours left today ({availableHours} hrs)
                  </label>
                  <input
                    id="replan-hours"
                    type="range"
                    min={1}
                    max={8}
                    step={0.5}
                    value={availableHours}
                    onChange={(e) => setAvailableHours(Number(e.target.value))}
                    className="mt-3 w-full accent-[#4355D6]"
                  />
                  <div className="mt-1 flex justify-between text-[11px] text-[#646A7A] tabular-nums">
                    <span>1 hr</span>
                    <span>4 hrs</span>
                    <span>8 hrs</span>
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-medium text-[#454B59]">
                    Current energy
                  </span>
                  <div className="mt-1.5 grid grid-cols-3 gap-2">
                    {(['low', 'medium', 'high'] as const).map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => setEnergy(lvl)}
                        aria-pressed={energy === lvl}
                        className={`min-h-[40px] rounded-xl border text-xs font-medium capitalize transition-colors ${
                          energy === lvl
                            ? 'border-[#4355D6] bg-[#EEF0FD] text-[#1E2554]'
                            : 'border-[#E2DFD7] bg-[#FAF9F6] text-[#5A6070]'
                        }`}
                      >
                        {lvl}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <label
                  htmlFor="replan-mock"
                  className="block text-xs font-medium text-[#454B59]"
                >
                  Upcoming mock test or deadline (optional)
                </label>
                <input
                  id="replan-mock"
                  type="text"
                  value={upcomingMock}
                  onChange={(e) => setUpcomingMock(e.target.value)}
                  placeholder="e.g., Sunday NEET Part Test"
                  className="mt-1.5 min-h-[42px] w-full rounded-xl border border-[#DDDAD2] bg-[#FAF9F6] px-3 text-sm focus:border-[#4355D6] focus:bg-white focus:outline-none"
                />
              </div>

              {error && (
                <p role="alert" className="text-xs text-[#B83B4B]">
                  {error}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] rounded-xl border border-[#DDDAD2] px-4 text-sm font-medium text-[#454B59]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#4355D6] px-5 text-sm font-semibold text-white hover:bg-[#3746BC] disabled:opacity-60"
                >
                  <RefreshCw
                    className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>{loading ? 'Building recovery plan…' : 'Build recovery plan'}</span>
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-5">
              <div className="rounded-2xl bg-[#EEF0FD]/65 p-4">
                <p className="text-xs font-semibold text-[#4355D6]">
                  PACE’s trade-off summary
                </p>
                <p className="mt-1.5 text-sm leading-relaxed text-[#1E2554]">
                  {proposal.mentorExplanation}
                </p>
              </div>

              {/* Prioritized Today */}
              <div>
                <h3 className="font-display text-sm font-semibold text-[#1A1D26]">
                  Prioritized for today ({proposal.prioritizedToday.reduce((s, t) => s + t.durationMin, 0)} min total)
                </h3>
                <ul className="mt-2 divide-y divide-[#EFECE6] rounded-2xl border border-[#E7E5E0] bg-white px-4">
                  {proposal.prioritizedToday.map((item, idx) => (
                    <li key={idx} className="py-3">
                      <p className="text-sm font-medium text-[#1A1D26]">{item.title}</p>
                      <p className="mt-0.5 text-xs text-[#5A6070] tabular-nums">
                        {item.subject} · {item.durationMin} min · {item.reason}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Deferred */}
              {proposal.deferred.length > 0 && (
                <div>
                  <h3 className="font-display text-sm font-semibold text-[#9A5508]">
                    Deferred to upcoming days (so today stays realistic)
                  </h3>
                  <ul className="mt-2 space-y-2 rounded-2xl border border-[#EFECE6] bg-[#FAF9F6] p-4">
                    {proposal.deferred.map((item, idx) => (
                      <li key={idx} className="text-xs leading-relaxed text-[#454B59]">
                        <span className="font-semibold text-[#1A1D26]">{item.title}</span>
                        <span> ({item.subject}) — {item.reason}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Consciously Dropped */}
              {proposal.dropped.length > 0 && (
                <div>
                  <h3 className="font-display text-sm font-semibold text-[#646A7A]">
                    Consciously dropped to protect sleep & focus
                  </h3>
                  <ul className="mt-2 space-y-2 rounded-2xl border border-[#EFECE6] bg-[#FAF9F6] p-4">
                    {proposal.dropped.map((item, idx) => (
                      <li key={idx} className="text-xs leading-relaxed text-[#5A6070]">
                        <span className="font-semibold text-[#1A1D26]">{item.title}</span>
                        <span> ({item.subject}) — {item.reason}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex flex-col gap-2 border-t border-[#EFECE6] pt-4 sm:flex-row sm:justify-between">
                <button
                  type="button"
                  onClick={() => setProposal(null)}
                  className="min-h-[44px] rounded-xl border border-[#DDDAD2] px-4 text-sm font-medium text-[#454B59]"
                >
                  Adjust hours / context
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onApplyRecovery(proposal);
                    setProposal(null);
                    onClose();
                  }}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#4355D6] px-5 text-sm font-semibold text-white hover:bg-[#3746BC]"
                >
                  <Check className="h-4 w-4" aria-hidden="true" />
                  <span>Apply recovery plan</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
