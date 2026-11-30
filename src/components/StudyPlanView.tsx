import React, { useState } from 'react';
import {
  Check,
  Clock,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import {
  addDays,
  computeDailyProgress,
  formatLocalDate,
  getBacklogTasks,
  validateTaskInput,
} from '../domain/paceEngine';
import { SETBACK_REASON_OPTIONS } from '../domain/mentorIntelligence';
import { prefillSessionFromTask } from '../domain/studySession';
import type {
  PaceAppState,
  SessionStartDraft,
  StudyTask,
  Subject,
  TaskPriority,
  TaskStatus,
  TaskType,
} from '../types/pace';

interface StudyPlanViewProps {
  state: PaceAppState;
  onAddTask: (task: Omit<StudyTask, 'id'>) => void;
  onUpdateTask: (taskId: string, patch: Partial<StudyTask>) => void;
  onUpdateTaskStatus: (taskId: string, status: TaskStatus, obstacleReason?: string) => void;
  onDeleteTask: (taskId: string) => void;
  onOpenReplan: () => void;
  onStartStudySession: (draft: SessionStartDraft) => void;
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const TYPE_LABEL: Record<TaskType, string> = {
  learn: 'Learning',
  practice: 'Practice',
  revision: 'Revision',
  mock_review: 'Mock Review',
};

const STATUS_LABEL: Record<TaskStatus, { text: string; color: string }> = {
  pending: { text: 'Pending', color: 'text-[#5A6070]' },
  in_progress: { text: 'In progress', color: 'text-[#4355D6]' },
  partial: { text: 'Partial', color: 'text-[#B4690E]' },
  completed: { text: 'Done', color: 'text-[#2D7A56]' },
  deferred: { text: 'Deferred', color: 'text-[#7E8494]' },
};

export const StudyPlanView: React.FC<StudyPlanViewProps> = ({
  state,
  onAddTask,
  onUpdateTask,
  onUpdateTaskStatus,
  onDeleteTask,
  onOpenReplan,
  onStartStudySession,
}) => {
  const todayStr = formatLocalDate(new Date());
  const dateOptions = [0, 1, 2].map((offset) => {
    const date = addDays(todayStr, offset);
    const [y, m, d] = date.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return {
      date,
      label: offset === 0 ? 'Today' : offset === 1 ? 'Tomorrow' : DAY_NAMES[dt.getDay()],
      shortDate: `${d} ${dt.toLocaleString('en-IN', { month: 'short' })}`,
    };
  });

  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [formOpen, setFormOpen] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState<Subject>('Physics');
  const [taskType, setTaskType] = useState<TaskType>('practice');
  const [priority, setPriority] = useState<TaskPriority>('high');
  const [durationInput, setDurationInput] = useState('40');
  const [scheduledSlot, setScheduledSlot] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [setbackPrompt, setSetbackPrompt] = useState<{
    taskId: string;
    status: 'partial' | 'deferred';
  } | null>(null);

  const dayTasks = state.tasks.filter((t) => t.date === selectedDate);
  const daySummary = computeDailyProgress(state.tasks, selectedDate);
  const backlogTasks = getBacklogTasks(state.tasks, todayStr);

  const openNewForm = () => {
    setEditingTaskId(null);
    setTitle('');
    setSubject('Physics');
    setTaskType('practice');
    setPriority('high');
    setDurationInput('40');
    setScheduledSlot('');
    setNotes('');
    setFormError(null);
    setFormOpen(true);
  };

  const openEditForm = (task: StudyTask) => {
    setEditingTaskId(task.id);
    setTitle(task.title);
    setSubject(task.subject);
    setTaskType(task.type);
    setPriority(task.priority);
    setDurationInput(String(task.durationMin));
    setScheduledSlot(task.scheduledSlot ?? '');
    setNotes(task.notes ?? '');
    setFormError(null);
    setFormOpen(true);
  };

  const handleSaveTask = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedDuration = durationInput.trim() === '' ? Number.NaN : Number(durationInput);
    const check = validateTaskInput({
      title,
      durationMin: parsedDuration,
      subject,
    });
    if (!check.valid) {
      setFormError(check.error ?? 'Check task details.');
      return;
    }

    if (editingTaskId) {
      onUpdateTask(editingTaskId, {
        title: title.trim(),
        subject,
        type: taskType,
        priority,
        durationMin: parsedDuration,
        scheduledSlot: scheduledSlot.trim() || undefined,
        notes: notes.trim() || undefined,
      });
    } else {
      onAddTask({
        date: selectedDate,
        title: title.trim(),
        subject,
        type: taskType,
        priority,
        durationMin: parsedDuration,
        status: 'pending',
        scheduledSlot: scheduledSlot.trim() || undefined,
        notes: notes.trim() || undefined,
      });
    }

    setFormOpen(false);
    setFormError(null);
  };

  return (
    <div className="mx-auto max-w-6xl px-4 pb-28 pt-5 sm:px-6 md:pb-12 md:pt-8">
      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#1E2554] sm:text-3xl">
            Study plan
          </h1>
          <p className="mt-1 text-sm text-[#5A6070]">
            Realistic 3-day horizon — editable anytime, without losing sleep or balance.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenReplan}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#4355D6] bg-[#EEF0FD]/60 px-4 py-2 text-sm font-semibold text-[#1E2554] hover:bg-[#EEF0FD]"
          >
            <RefreshCw className="h-4 w-4 text-[#4355D6]" aria-hidden="true" />
            <span>Replan backlog</span>
          </button>
          <button
            type="button"
            onClick={openNewForm}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#4355D6] px-4 py-2 text-sm font-semibold text-white hover:bg-[#3746BC]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Add task</span>
          </button>
        </div>
      </div>

      {/* 3-Day Date Selector */}
      <div
        role="tablist"
        aria-label="Select study plan day"
        className="mt-6 flex items-center gap-2 overflow-x-auto pb-1"
      >
        {dateOptions.map((opt) => {
          const active = selectedDate === opt.date;
          const summary = computeDailyProgress(state.tasks, opt.date);
          return (
            <button
              key={opt.date}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSelectedDate(opt.date)}
              className={`flex min-h-[56px] min-w-[128px] flex-col items-start justify-center rounded-2xl border px-4 py-2 text-left transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'border-[#1E2554] bg-[#1E2554] text-white'
                  : 'border-[#E7E5E0] bg-white text-[#1A1D26] hover:border-[#CFCBC2]'
              }`}
            >
              <span className="text-sm font-semibold">{opt.label}</span>
              <span
                className={`text-xs tabular-nums ${
                  active ? 'text-[#C6CFF8]' : 'text-[#646A7A]'
                }`}
              >
                {opt.shortDate} · {summary.plannedMinutes} min
              </span>
            </button>
          );
        })}
      </div>

      {/* Inline Add/Edit Task Form */}
      {formOpen && (
        <form
          onSubmit={handleSaveTask}
          aria-label={editingTaskId ? 'Edit study task' : 'Add new study task'}
          className="mt-6 rounded-3xl border border-[#D4DAFA] bg-white p-5 sm:p-6"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-[#1E2554]">
              {editingTaskId ? 'Edit study task' : 'Add a realistic study task'}
            </h2>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              aria-label="Close task form"
              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-[#5A6070] hover:bg-[#F8F7F4]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="task-title" className="block text-xs font-medium text-[#454B59]">
                Task title
              </label>
              <input
                id="task-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Electrostatics Gauss Law — 10 NCERT numericals"
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#DDDAD2] bg-[#FAF9F6] px-3.5 text-sm focus:border-[#4355D6] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="task-subject" className="block text-xs font-medium text-[#454B59]">
                Subject
              </label>
              <select
                id="task-subject"
                value={subject}
                onChange={(e) => setSubject(e.target.value as Subject)}
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#DDDAD2] bg-[#FAF9F6] px-3 text-sm focus:border-[#4355D6] focus:bg-white focus:outline-none"
              >
                <option value="Physics">Physics</option>
                <option value="Chemistry">Chemistry</option>
                <option value="Biology">Biology</option>
              </select>
            </div>

            <div>
              <label htmlFor="task-type" className="block text-xs font-medium text-[#454B59]">
                Study mode
              </label>
              <select
                id="task-type"
                value={taskType}
                onChange={(e) => setTaskType(e.target.value as TaskType)}
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#DDDAD2] bg-[#FAF9F6] px-3 text-sm focus:border-[#4355D6] focus:bg-white focus:outline-none"
              >
                <option value="learn">Learning (Lecture / Reading)</option>
                <option value="practice">Practice (PYQs / MCQs)</option>
                <option value="revision">Revision (NCERT / Notes)</option>
                <option value="mock_review">Mock Test Review</option>
              </select>
            </div>

            <div>
              <label htmlFor="task-priority" className="block text-xs font-medium text-[#454B59]">
                Priority
              </label>
              <select
                id="task-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#DDDAD2] bg-[#FAF9F6] px-3 text-sm focus:border-[#4355D6] focus:bg-white focus:outline-none"
              >
                <option value="high">High priority</option>
                <option value="medium">Medium priority</option>
                <option value="low">Flexible / Low</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="task-duration" className="block text-xs font-medium text-[#454B59]">
                  Duration (min)
                </label>
                <input
                  id="task-duration"
                  type="number"
                  min={10}
                  max={240}
                  value={durationInput}
                  onChange={(e) => setDurationInput(e.target.value)}
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#DDDAD2] bg-[#FAF9F6] px-3 text-sm tabular-nums focus:border-[#4355D6] focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="task-slot" className="block text-xs font-medium text-[#454B59]">
                  Time slot (optional)
                </label>
                <input
                  id="task-slot"
                  type="text"
                  value={scheduledSlot}
                  onChange={(e) => setScheduledSlot(e.target.value)}
                  placeholder="06:00 PM"
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#DDDAD2] bg-[#FAF9F6] px-3 text-sm focus:border-[#4355D6] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="task-notes" className="block text-xs font-medium text-[#454B59]">
                Note / starting cue (optional)
              </label>
              <input
                id="task-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g., Phone in another room, just complete first 8 questions"
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#DDDAD2] bg-[#FAF9F6] px-3.5 text-sm focus:border-[#4355D6] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          {formError && (
            <p role="alert" className="mt-3 text-xs font-medium text-[#B83B4B]">
              {formError}
            </p>
          )}

          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="min-h-[44px] rounded-xl border border-[#DDDAD2] px-4 text-sm font-medium text-[#454B59]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[44px] rounded-xl bg-[#4355D6] px-5 text-sm font-semibold text-white hover:bg-[#3746BC]"
            >
              {editingTaskId ? 'Save changes' : 'Save task'}
            </button>
          </div>
        </form>
      )}

      {/* Tasks Grid */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section
          aria-label="Scheduled study tasks"
          className="rounded-3xl border border-[#E7E5E0] bg-white p-5 sm:p-6 lg:col-span-8"
        >
          <div className="flex items-center justify-between border-b border-[#EFECE6] pb-4">
            <h2 className="font-display text-base font-semibold text-[#1A1D26]">
              Scheduled sessions
            </h2>
            <span className="text-xs text-[#646A7A] tabular-nums">
              {daySummary.completedMinutes} / {daySummary.plannedMinutes} min · {daySummary.completionPercent}%
            </span>
          </div>

          {dayTasks.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm font-medium text-[#1A1D26]">
                No sessions planned for this day yet.
              </p>
              <p className="mt-1 text-xs text-[#646A7A]">
                Add 2–3 focused blocks rather than overloading your day.
              </p>
            </div>
          ) : (
            <ul className="mt-2 divide-y divide-[#EFECE6]">
              {dayTasks.map((task) => {
                const statusInfo = STATUS_LABEL[task.status];
                return (
                  <li key={task.id} className="py-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p
                          className={`text-sm font-semibold leading-snug ${
                            task.status === 'completed'
                              ? 'text-[#7E8494] line-through'
                              : 'text-[#1A1D26]'
                          }`}
                        >
                          {task.title}
                        </p>
                        <p className="mt-1 text-xs text-[#5A6070] tabular-nums">
                          <span>{task.subject}</span>
                          <span aria-hidden="true"> · </span>
                          <span>{TYPE_LABEL[task.type]}</span>
                          <span aria-hidden="true"> · </span>
                          <span>{task.durationMin} min</span>
                          {task.scheduledSlot && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span>{task.scheduledSlot}</span>
                            </>
                          )}
                          <span aria-hidden="true"> · </span>
                          <span className={`font-medium ${statusInfo.color}`}>
                            {statusInfo.text}
                          </span>
                        </p>
                        {task.notes && (
                          <p className="mt-1.5 text-xs leading-relaxed text-[#646A7A]">
                            {task.notes}
                          </p>
                        )}
                        {task.obstacleReason && (
                          <p className="mt-1 text-xs text-[#9A5508]">
                            Reason noted: {task.obstacleReason}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditForm(task)}
                          aria-label={`Edit "${task.title}"`}
                          className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-[#5A6070] hover:bg-[#F8F7F4]"
                        >
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteTask(task.id)}
                          aria-label={`Delete "${task.title}"`}
                          className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-[#5A6070] hover:bg-[#FDF2F4] hover:text-[#B83B4B]"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {/* Quick Status Controls */}
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {task.status !== 'completed' && (
                        <button
                          type="button"
                          data-testid={`plan-start-session-${task.id}`}
                          onClick={() =>
                            onStartStudySession(prefillSessionFromTask(task, 'plan'))
                          }
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#1E2554] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#2C3570]"
                        >
                          <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                          <span>Start session</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setSetbackPrompt(null);
                          onUpdateTaskStatus(
                            task.id,
                            task.status === 'completed' ? 'pending' : 'completed',
                          );
                        }}
                        className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors ${
                          task.status === 'completed'
                            ? 'border-[#2D7A56] bg-[#EDF7F1] text-[#2D7A56]'
                            : 'border-[#E2DFD7] bg-white text-[#454B59] hover:bg-[#F8F7F4]'
                        }`}
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Done</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          onUpdateTaskStatus(task.id, 'partial');
                          setSetbackPrompt({ taskId: task.id, status: 'partial' });
                        }}
                        className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors ${
                          task.status === 'partial'
                            ? 'border-[#B4690E] bg-[#FEF6E8] text-[#9A5508]'
                            : 'border-[#E2DFD7] bg-white text-[#454B59] hover:bg-[#F8F7F4]'
                        }`}
                      >
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Partial</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (task.status === 'deferred') {
                            setSetbackPrompt(null);
                            onUpdateTaskStatus(task.id, 'pending');
                          } else {
                            onUpdateTaskStatus(task.id, 'deferred');
                            setSetbackPrompt({ taskId: task.id, status: 'deferred' });
                          }
                        }}
                        className={`inline-flex min-h-[36px] items-center rounded-lg border px-3 text-xs font-medium transition-colors ${
                          task.status === 'deferred'
                            ? 'border-[#7E8494] bg-[#F4F3EF] text-[#1E2554]'
                            : 'border-[#E2DFD7] bg-white text-[#5A6070] hover:bg-[#F8F7F4]'
                        }`}
                      >
                        {task.status === 'deferred' ? 'Restore' : 'Defer'}
                      </button>
                    </div>

                    {/* Optional, non-blocking setback note so PACE remembers why */}
                    {setbackPrompt?.taskId === task.id && (
                      <div className="mt-2.5 rounded-xl border border-[#EFECE6] bg-[#FAF9F6] p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs text-[#5A6070]">
                            Optional: what got in the way?
                          </span>
                          <button
                            type="button"
                            onClick={() => setSetbackPrompt(null)}
                            className="text-xs font-medium text-[#646A7A] hover:text-[#1A1D26]"
                          >
                            Skip
                          </button>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {SETBACK_REASON_OPTIONS.map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => {
                                onUpdateTaskStatus(task.id, setbackPrompt.status, opt.label);
                                setSetbackPrompt(null);
                              }}
                              className="min-h-[32px] rounded-lg border border-[#E2DFD7] bg-white px-2.5 text-xs text-[#383E4C] hover:border-[#4355D6]/50 hover:bg-[#EEF0FD]/50"
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Right Backlog Column */}
        <aside className="space-y-5 lg:col-span-4">
          <section
            aria-label="Unfinished backlog from earlier days"
            className="rounded-3xl border border-[#E7E5E0] bg-white p-5 sm:p-6"
          >
            <h2 className="font-display text-base font-semibold text-[#1A1D26]">
              Pending backlog ({backlogTasks.length})
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#646A7A]">
              Unfinished items from earlier days stay here rather than automatically crowding today.
            </p>

            {backlogTasks.length === 0 ? (
              <p className="mt-4 text-sm text-[#2D7A56]">
                No pending backlog from earlier days.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-[#EFECE6]">
                {backlogTasks.map((item) => (
                  <li key={item.id} className="py-3">
                    <p className="text-sm font-medium text-[#1A1D26]">{item.title}</p>
                    <p className="mt-0.5 text-xs text-[#646A7A] tabular-nums">
                      {item.subject} · {item.durationMin} min · {item.status === 'partial' ? 'Partially done' : 'Unfinished'}
                    </p>
                    {item.obstacleReason && (
                      <p className="mt-1 text-xs text-[#9A5508]">
                        Note: {item.obstacleReason}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}

            <button
              type="button"
              onClick={onOpenReplan}
              className="mt-4 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#1E2554] px-4 text-xs font-semibold text-white hover:bg-[#2C3570]"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Prioritize backlog with PACE</span>
            </button>
          </section>
        </aside>
      </div>
    </div>
  );
};
