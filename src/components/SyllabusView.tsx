import React, { useMemo, useState } from 'react';
import { Flag, Mic, Search } from 'lucide-react';
import { computeSyllabusStats } from '../domain/paceEngine';
import type {
  PaceAppState,
  Subject,
  SyllabusStatus,
} from '../types/pace';

interface SyllabusViewProps {
  state: PaceAppState;
  onSetTopicStatus: (topicId: string, status: SyllabusStatus) => void;
  onToggleTopicWeak: (topicId: string) => void;
  onAskPaceAboutTopic: (prompt: string) => void;
}

const STATUS_OPTIONS: { id: SyllabusStatus; label: string }[] = [
  { id: 'not_started', label: 'Not Started' },
  { id: 'learning', label: 'Learning' },
  { id: 'practice', label: 'Practice' },
  { id: 'revision', label: 'Revision' },
];

export const SyllabusView: React.FC<SyllabusViewProps> = ({
  state,
  onSetTopicStatus,
  onToggleTopicWeak,
  onAskPaceAboutTopic,
}) => {
  const [subjectFilter, setSubjectFilter] = useState<'All' | Subject>('All');
  const [statusFilter, setStatusFilter] = useState<'all' | SyllabusStatus>('all');
  const [query, setQuery] = useState('');

  const stats = useMemo(() => computeSyllabusStats(state.syllabus), [state.syllabus]);

  const filteredTopics = useMemo(() => {
    const q = query.trim().toLowerCase();
    return state.syllabus.filter((t) => {
      if (subjectFilter !== 'All' && t.subject !== subjectFilter) return false;
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (q && !`${t.chapter} ${t.unit} ${t.subject}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [state.syllabus, subjectFilter, statusFilter, query]);

  return (
    <div className="mx-auto max-w-6xl px-4 pb-28 pt-5 sm:px-6 md:pb-12 md:pt-8">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#1E2554] sm:text-3xl">
            NEET UG syllabus
          </h1>
          <p className="mt-1 text-sm text-[#5A6070]">
            Track every NCERT chapter honestly across Not Started, Learning, Practice, and Revision.
          </p>
        </div>
        <p className="font-mono text-sm font-semibold text-[#1E2554] tabular-nums">
          {stats.overallPercent}% weighted mastery
        </p>
      </div>

      {/* Subject Progress Summary Strip */}
      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        {stats.bySubject.map((item) => (
          <button
            key={item.subject}
            type="button"
            onClick={() =>
              setSubjectFilter((prev) => (prev === item.subject ? 'All' : item.subject))
            }
            aria-pressed={subjectFilter === item.subject}
            className={`rounded-3xl border p-5 text-left transition-colors ${
              subjectFilter === item.subject
                ? 'border-[#4355D6] bg-[#EEF0FD]/55'
                : 'border-[#E7E5E0] bg-white hover:border-[#CFCBC2]'
            }`}
          >
            <div className="flex items-baseline justify-between">
              <h2 className="font-display text-base font-semibold text-[#1A1D26]">
                {item.subject}
              </h2>
              <span className="font-mono text-lg font-semibold text-[#1E2554] tabular-nums">
                {item.progressPercent}%
              </span>
            </div>
            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[#ECEAE4]">
              <div
                className="h-full rounded-full bg-[#4355D6] transition-all duration-300"
                style={{ width: `${item.progressPercent}%` }}
              />
            </div>
            <p className="mt-3 text-xs text-[#646A7A] tabular-nums">
              {item.revision} Revision · {item.practice} Practice · {item.learning} Learning · {item.notStarted} Left
            </p>
          </button>
        ))}
      </div>

      {/* Filter & Search Bar */}
      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="group"
          aria-label="Filter syllabus by status"
          className="flex items-center gap-1 overflow-x-auto rounded-xl bg-[#ECEAE4] p-1"
        >
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className={`min-h-[36px] rounded-lg px-3 text-xs font-medium whitespace-nowrap shrink-0 ${
              statusFilter === 'all'
                ? 'bg-white text-[#1E2554] shadow-xs'
                : 'text-[#5A6070] hover:text-[#1A1D26]'
            }`}
          >
            All ({state.syllabus.length})
          </button>
          {STATUS_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setStatusFilter(opt.id)}
              className={`min-h-[36px] rounded-lg px-3 text-xs font-medium whitespace-nowrap shrink-0 ${
                statusFilter === opt.id
                  ? 'bg-white text-[#1E2554] shadow-xs'
                  : 'text-[#5A6070] hover:text-[#1A1D26]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7E8494]"
            aria-hidden="true"
          />
          <label htmlFor="syllabus-search" className="sr-only">
            Search NCERT chapters
          </label>
          <input
            id="syllabus-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search chapter or unit…"
            className="min-h-[44px] w-full rounded-xl border border-[#DDDAD2] bg-white pl-10 pr-3.5 text-sm text-[#1A1D26] placeholder:text-[#7E8494] focus:border-[#4355D6] focus:outline-none"
          />
        </div>
      </div>

      {/* Chapter List */}
      <section
        aria-label="NCERT chapters"
        className="mt-5 rounded-3xl border border-[#E7E5E0] bg-white px-5 py-2 sm:px-6"
      >
        {filteredTopics.length === 0 ? (
          <p className="py-10 text-center text-sm text-[#5A6070]">
            No chapters match this filter. Try clearing the search or switching subjects.
          </p>
        ) : (
          <ul className="divide-y divide-[#EFECE6]">
            {filteredTopics.map((topic) => (
              <li
                key={topic.id}
                className="flex flex-col gap-3 py-4 lg:flex-row lg:items-center lg:justify-between"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-[#1A1D26]">
                    {topic.chapter}
                  </p>
                  <p className="mt-0.5 text-xs text-[#646A7A]">
                    <span>{topic.subject}</span>
                    <span aria-hidden="true"> · </span>
                    <span>Class {topic.ncertClass} NCERT</span>
                    <span aria-hidden="true"> · </span>
                    <span>{topic.unit}</span>
                    <span aria-hidden="true"> · </span>
                    <span>
                      {topic.weightage === 'high' ? 'High NEET weightage' : 'Medium weightage'}
                    </span>
                    {topic.isWeak && (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span className="font-medium text-[#B83B4B]">Marked weak</span>
                      </>
                    )}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {/* Status Segmented Selector */}
                  <div
                    role="group"
                    aria-label={`Status for ${topic.chapter}`}
                    className="flex items-center gap-1 rounded-xl bg-[#F4F3EF] p-1"
                  >
                    {STATUS_OPTIONS.map((opt) => {
                      const active = topic.status === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onSetTopicStatus(topic.id, opt.id)}
                          aria-pressed={active}
                          className={`min-h-[34px] rounded-lg px-2.5 text-xs font-medium transition-colors duration-100 whitespace-nowrap shrink-0 ${
                            active
                              ? opt.id === 'revision'
                                ? 'bg-[#2D7A56] text-white'
                                : opt.id === 'practice'
                                  ? 'bg-[#4355D6] text-white'
                                  : opt.id === 'learning'
                                    ? 'bg-[#1E2554] text-white'
                                    : 'bg-white text-[#1A1D26] shadow-xs'
                              : 'text-[#5A6070] hover:text-[#1A1D26]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() => onToggleTopicWeak(topic.id)}
                    aria-pressed={topic.isWeak}
                    aria-label={`Mark ${topic.chapter} as ${topic.isWeak ? 'not weak' : 'weak area'}`}
                    className={`flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border transition-colors ${
                      topic.isWeak
                        ? 'border-[#B83B4B]/40 bg-[#FDF2F4] text-[#B83B4B]'
                        : 'border-[#E2DFD7] bg-white text-[#646A7A] hover:text-[#1A1D26]'
                    }`}
                  >
                    <Flag className="h-4 w-4" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onAskPaceAboutTopic(
                        `Help me make a realistic plan for ${topic.chapter} (${topic.subject}). Right now my status is ${topic.status.replace('_', ' ')}.`,
                      )
                    }
                    aria-label={`Ask PACE about ${topic.chapter}`}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E2DFD7] bg-white px-3 text-xs font-medium text-[#4355D6] hover:bg-[#EEF0FD]/50"
                  >
                    <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Ask PACE</span>
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};
