import React, { useEffect, useState } from 'react';
import { Bell, Clock, RotateCcw, ShieldCheck } from 'lucide-react';
import {
  getNotificationCapability,
  requestBrowserNotificationPermission,
} from '../services/notificationService';
import type {
  CheckInKind,
  CheckInPreferences,
  LanguageMode,
  PaceAppState,
  ReminderFrequency,
  StudentProfile,
  Subject,
  VoicePreferences,
} from '../types/pace';

interface SettingsViewProps {
  state: PaceAppState;
  onChangeLanguage: (lang: LanguageMode) => void;
  onUpdateProfile: (patch: Partial<StudentProfile>) => void;
  onToggleWeakSubject: (subject: Subject) => void;
  onUpdateCheckInPrefs: (patch: Partial<CheckInPreferences>) => void;
  onUpdateCheckInSlot: (
    kind: CheckInKind,
    patch: { enabled?: boolean; time?: string },
  ) => void;
  onSnoozeReminders: (minutes: number) => void;
  onClearReminderSnooze: () => void;
  onUpdateVoicePrefs: (patch: Partial<VoicePreferences>) => void;
  onResetOnboarding: () => void;
}

const CHECKIN_META: { kind: CheckInKind; label: string; description: string }[] = [
  {
    kind: 'morning',
    label: 'Morning planning',
    description: 'Agree on realistic priorities before the day starts.',
  },
  {
    kind: 'milestone',
    label: 'Mid-day milestone',
    description: 'One gentle progress pulse halfway through your routine.',
  },
  {
    kind: 'followup',
    label: 'Task follow-up',
    description: 'Check whether your key study block started or hit a snag.',
  },
  {
    kind: 'evening',
    label: 'Evening reflection',
    description: '2-minute wrap-up to adjust tomorrow without guilt.',
  },
];

export const SettingsView: React.FC<SettingsViewProps> = ({
  state,
  onChangeLanguage,
  onUpdateProfile,
  onToggleWeakSubject,
  onUpdateCheckInPrefs,
  onUpdateCheckInSlot,
  onSnoozeReminders,
  onClearReminderSnooze,
  onUpdateVoicePrefs,
  onResetOnboarding,
}) => {
  const [notifCapability, setNotifCapability] = useState(() => getNotificationCapability());
  const [notifStatus, setNotifStatus] = useState<string>(() => getNotificationCapability().honestSummary);
  const [confirmReset, setConfirmReset] = useState(false);
  const [hoursInput, setHoursInput] = useState(String(state.profile.dailyHours));

  useEffect(() => {
    setHoursInput(String(state.profile.dailyHours));
  }, [state.profile.dailyHours]);

  const isSnoozed =
    typeof state.checkInPrefs.snoozedUntilMs === 'number' &&
    Date.now() < state.checkInPrefs.snoozedUntilMs;
  const snoozeUntilLabel = isSnoozed
    ? new Date(state.checkInPrefs.snoozedUntilMs!).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;
  const currentFrequency: ReminderFrequency = state.checkInPrefs.frequency ?? 'balanced';

  const handleRequestNotifications = async () => {
    if (!notifCapability.supported) {
      setNotifStatus(
        'This browser does not support desktop notifications. PACE will continue showing calm reminders inside the app.',
      );
      return;
    }
    if (state.checkInPrefs.browserNotifications && notifCapability.permission === 'granted') {
      onUpdateCheckInPrefs({ browserNotifications: false });
      setNotifStatus(
        'Browser alerts paused. PACE will show reminders only inside the app.',
      );
      return;
    }
    const permission = await requestBrowserNotificationPermission();
    const updated = getNotificationCapability();
    setNotifCapability(updated);
    if (permission === 'granted') {
      onUpdateCheckInPrefs({ browserNotifications: true });
      setNotifStatus(
        'Browser alerts enabled while PACE is open in a tab. Quiet hours and snooze are always respected.',
      );
    } else {
      onUpdateCheckInPrefs({ browserNotifications: false });
      setNotifStatus(
        'Notification permission was not granted. PACE will continue showing gentle in-app reminders.',
      );
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 pb-28 pt-5 sm:px-6 md:pb-12 md:pt-8">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#1E2554] sm:text-3xl">
          Settings & mentor preferences
        </h1>
        <p className="mt-1 text-sm text-[#5A6070]">
          PACE adapts to your language, study hours, and boundaries — never spammy, always under your control.
        </p>
      </div>

      <div className="mt-6 space-y-6">
        {/* Language & Voice */}
        <section
          aria-label="Language and voice settings"
          className="rounded-3xl border border-[#E7E5E0] bg-white p-5 sm:p-6"
        >
          <h2 className="font-display text-base font-semibold text-[#1A1D26]">
            Language & voice
          </h2>

          <div className="mt-4 space-y-5">
            <div>
              <span className="block text-xs font-medium text-[#454B59]">
                Mentor conversation language
              </span>
              <p className="mt-0.5 text-xs text-[#646A7A]">
                Switch anytime — PACE keeps all your study context intact.
              </p>
              <div className="mt-2.5 grid grid-cols-3 gap-2 sm:max-w-sm">
                {(
                  [
                    { id: 'hinglish', label: 'Hinglish' },
                    { id: 'english', label: 'English' },
                    { id: 'hindi', label: 'हिंदी' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeLanguage(opt.id)}
                    aria-pressed={state.profile.language === opt.id}
                    className={`min-h-[42px] rounded-xl border text-xs font-semibold transition-colors ${
                      state.profile.language === opt.id
                        ? 'border-[#4355D6] bg-[#EEF0FD] text-[#1E2554]'
                        : 'border-[#E2DFD7] bg-[#FAF9F6] text-[#5A6070] hover:bg-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-3 border-t border-[#EFECE6] pt-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-medium text-[#1A1D26]">
                  Speak PACE responses aloud automatically
                </p>
                <p className="text-xs text-[#646A7A]">
                  You can always replay or pause any reply manually.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={state.voicePrefs.autoSpeak}
                onClick={() =>
                  onUpdateVoicePrefs({ autoSpeak: !state.voicePrefs.autoSpeak })
                }
                className={`min-h-[40px] min-w-[84px] self-start rounded-xl border px-4 text-xs font-semibold transition-colors sm:self-auto ${
                  state.voicePrefs.autoSpeak
                    ? 'border-[#4355D6] bg-[#4355D6] text-white'
                    : 'border-[#DDDAD2] bg-[#FAF9F6] text-[#5A6070]'
                }`}
              >
                {state.voicePrefs.autoSpeak ? 'On' : 'Off'}
              </button>
            </div>

            <div className="flex flex-col gap-3 border-t border-[#EFECE6] pt-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-medium text-[#1A1D26]">
                  Voice playback engine
                </p>
                <p className="text-xs text-[#646A7A]">
                  Natural Gemini voice falls back to your device voice automatically if offline.
                </p>
              </div>
              <div className="flex items-center gap-1 rounded-xl bg-[#ECEAE4] p-1 self-start">
                <button
                  type="button"
                  onClick={() => onUpdateVoicePrefs({ voiceEngine: 'gemini' })}
                  className={`min-h-[36px] rounded-lg px-3 text-xs font-medium ${
                    state.voicePrefs.voiceEngine === 'gemini'
                      ? 'bg-white text-[#1E2554] shadow-xs'
                      : 'text-[#5A6070]'
                  }`}
                >
                  Natural AI voice
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateVoicePrefs({ voiceEngine: 'browser' })}
                  className={`min-h-[36px] rounded-lg px-3 text-xs font-medium ${
                    state.voicePrefs.voiceEngine === 'browser'
                      ? 'bg-white text-[#1E2554] shadow-xs'
                      : 'text-[#5A6070]'
                  }`}
                >
                  Device voice
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Proactive Check-ins & Quiet Hours */}
        <section
          aria-label="Check-in schedule and quiet hours"
          className="rounded-3xl border border-[#E7E5E0] bg-white p-5 sm:p-6"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-[#1A1D26]">
                Proactive check-ins
              </h2>
              <p className="mt-0.5 text-xs text-[#646A7A]">
                Opt-in, adjustable, and strictly silent during your quiet hours.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={state.checkInPrefs.enabled}
              onClick={() =>
                onUpdateCheckInPrefs({ enabled: !state.checkInPrefs.enabled })
              }
              className={`min-h-[40px] min-w-[96px] self-start rounded-xl border px-4 text-xs font-semibold transition-colors sm:self-auto ${
                state.checkInPrefs.enabled
                  ? 'border-[#4355D6] bg-[#4355D6] text-white'
                  : 'border-[#DDDAD2] bg-[#FAF9F6] text-[#5A6070]'
              }`}
            >
              {state.checkInPrefs.enabled ? 'Enabled' : 'Paused'}
            </button>
          </div>

          {/* Conservative Frequency & Snooze Controls */}
          <div className="mt-4 flex flex-col gap-3 rounded-2xl border border-[#EFECE6] bg-[#FAF9F6] p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-semibold text-[#1E2554]">
                Reminder frequency
              </p>
              <p className="mt-0.5 text-xs text-[#646A7A]">
                Conservative by default — never repeats or nags.
              </p>
              <div className="mt-2 inline-flex rounded-xl bg-[#ECEAE4] p-1">
                {(
                  [
                    { id: 'off', label: 'Off' },
                    { id: 'minimal', label: 'Minimal' },
                    { id: 'balanced', label: 'Balanced' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateCheckInPrefs({ frequency: opt.id })}
                    aria-pressed={currentFrequency === opt.id}
                    className={`min-h-[32px] rounded-lg px-3 text-xs font-medium transition-colors ${
                      currentFrequency === opt.id
                        ? 'bg-white text-[#1E2554] shadow-2xs'
                        : 'text-[#5A6070]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {isSnoozed ? (
                <button
                  type="button"
                  onClick={onClearReminderSnooze}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#D4DAFA] bg-white px-3 text-xs font-semibold text-[#4355D6]"
                >
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Snoozed until {snoozeUntilLabel} · Resume</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onSnoozeReminders(120)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#DDDAD2] bg-white px-3 text-xs font-medium text-[#454B59] hover:bg-[#F8F7F4]"
                >
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Snooze 2 hours</span>
                </button>
              )}
            </div>
          </div>

          <div className="mt-5 divide-y divide-[#EFECE6]">
            {CHECKIN_META.map((item) => {
              const slot = state.checkInPrefs.slots[item.kind];
              return (
                <div
                  key={item.kind}
                  className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <p className="text-sm font-medium text-[#1A1D26]">{item.label}</p>
                    <p className="text-xs text-[#646A7A]">{item.description}</p>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <label htmlFor={`time-${item.kind}`} className="sr-only">
                      {item.label} time
                    </label>
                    <input
                      id={`time-${item.kind}`}
                      type="time"
                      value={slot.time}
                      disabled={!state.checkInPrefs.enabled || !slot.enabled}
                      onChange={(e) =>
                        onUpdateCheckInSlot(item.kind, { time: e.target.value })
                      }
                      className="min-h-[40px] rounded-xl border border-[#DDDAD2] bg-[#FAF9F6] px-2.5 font-mono text-xs tabular-nums disabled:opacity-50"
                    />
                    <button
                      type="button"
                      role="switch"
                      aria-label={`Toggle ${item.label}`}
                      aria-checked={slot.enabled}
                      disabled={!state.checkInPrefs.enabled}
                      onClick={() =>
                        onUpdateCheckInSlot(item.kind, { enabled: !slot.enabled })
                      }
                      className={`min-h-[40px] min-w-[68px] rounded-xl border px-3 text-xs font-semibold disabled:opacity-40 ${
                        slot.enabled
                          ? 'border-[#1E2554] bg-[#1E2554] text-white'
                          : 'border-[#DDDAD2] bg-white text-[#5A6070]'
                      }`}
                    >
                      {slot.enabled ? 'On' : 'Off'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Quiet Hours */}
          <div className="mt-4 grid grid-cols-1 gap-4 border-t border-[#EFECE6] pt-4 sm:grid-cols-2">
            <div>
              <label htmlFor="quiet-start" className="block text-xs font-medium text-[#454B59]">
                Quiet hours start (sleep protection)
              </label>
              <input
                id="quiet-start"
                type="time"
                value={state.checkInPrefs.quietHoursStart}
                onChange={(e) =>
                  onUpdateCheckInPrefs({ quietHoursStart: e.target.value })
                }
                className="mt-1.5 min-h-[42px] w-full rounded-xl border border-[#DDDAD2] bg-[#FAF9F6] px-3 font-mono text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="quiet-end" className="block text-xs font-medium text-[#454B59]">
                Quiet hours end
              </label>
              <input
                id="quiet-end"
                type="time"
                value={state.checkInPrefs.quietHoursEnd}
                onChange={(e) =>
                  onUpdateCheckInPrefs({ quietHoursEnd: e.target.value })
                }
                className="mt-1.5 min-h-[42px] w-full rounded-xl border border-[#DDDAD2] bg-[#FAF9F6] px-3 font-mono text-sm tabular-nums"
              />
            </div>
          </div>

          {/* Honest Notification Scope & Opt-in */}
          <div className="mt-4 flex flex-col gap-3 rounded-2xl bg-[#F8F7F4] p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-[#1E2554]">
                Browser alerts (open-tab only)
              </p>
              <p className="text-xs leading-relaxed text-[#454B59]">{notifStatus}</p>
            </div>
            <button
              type="button"
              onClick={() => void handleRequestNotifications()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#DDDAD2] bg-white px-3.5 text-xs font-semibold text-[#1E2554] hover:bg-[#EEF0FD]/40 shrink-0"
            >
              <Bell className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {state.checkInPrefs.browserNotifications &&
                notifCapability.permission === 'granted'
                  ? 'Turn off browser alerts'
                  : 'Enable browser alerts'}
              </span>
            </button>
          </div>
        </section>

        {/* Study Profile & Availability */}
        <section
          aria-label="Study availability and exam profile"
          className="rounded-3xl border border-[#E7E5E0] bg-white p-5 sm:p-6"
        >
          <h2 className="font-display text-base font-semibold text-[#1A1D26]">
            Study availability & profile
          </h2>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="set-name" className="block text-xs font-medium text-[#454B59]">
                Student name
              </label>
              <input
                id="set-name"
                type="text"
                value={state.profile.name}
                onChange={(e) => onUpdateProfile({ name: e.target.value })}
                className="mt-1.5 min-h-[42px] w-full rounded-xl border border-[#DDDAD2] bg-[#FAF9F6] px-3 text-sm focus:border-[#4355D6] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="set-exam-date" className="block text-xs font-medium text-[#454B59]">
                Target NEET UG date
              </label>
              <input
                id="set-exam-date"
                type="date"
                value={state.profile.examDate}
                onChange={(e) => onUpdateProfile({ examDate: e.target.value })}
                className="mt-1.5 min-h-[42px] w-full rounded-xl border border-[#DDDAD2] bg-[#FAF9F6] px-3 font-mono text-sm tabular-nums focus:border-[#4355D6] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="set-hours" className="block text-xs font-medium text-[#454B59]">
                Realistic daily self-study hours
              </label>
              <input
                id="set-hours"
                type="number"
                min={1}
                max={14}
                step={0.5}
                value={hoursInput}
                onChange={(e) => {
                  const raw = e.target.value;
                  setHoursInput(raw);
                  const num = Number(raw);
                  if (raw !== '' && Number.isFinite(num) && num >= 1 && num <= 14) {
                    onUpdateProfile({ dailyHours: num });
                  }
                }}
                onBlur={() => {
                  const num = Number(hoursInput);
                  const clamped =
                    hoursInput !== '' && Number.isFinite(num)
                      ? Math.min(14, Math.max(1, num))
                      : state.profile.dailyHours;
                  onUpdateProfile({ dailyHours: clamped });
                  setHoursInput(String(clamped));
                }}
                className="mt-1.5 min-h-[42px] w-full rounded-xl border border-[#DDDAD2] bg-[#FAF9F6] px-3 font-mono text-sm tabular-nums focus:border-[#4355D6] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <span className="block text-xs font-medium text-[#454B59]">
                Subjects needing extra focus
              </span>
              <div className="mt-1.5 grid grid-cols-3 gap-2">
                {(['Physics', 'Chemistry', 'Biology'] as Subject[]).map((subj) => {
                  const active = state.profile.weakSubjects.includes(subj);
                  return (
                    <button
                      key={subj}
                      type="button"
                      onClick={() => onToggleWeakSubject(subj)}
                      aria-pressed={active}
                      className={`min-h-[42px] rounded-xl border text-xs font-medium transition-colors ${
                        active
                          ? 'border-[#4355D6] bg-[#EEF0FD] text-[#1E2554]'
                          : 'border-[#E2DFD7] bg-[#FAF9F6] text-[#5A6070]'
                      }`}
                    >
                      {subj}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="set-routine" className="block text-xs font-medium text-[#454B59]">
                Daily routine / coaching timing
              </label>
              <input
                id="set-routine"
                type="text"
                value={state.profile.studyRoutine}
                onChange={(e) => onUpdateProfile({ studyRoutine: e.target.value })}
                className="mt-1.5 min-h-[42px] w-full rounded-xl border border-[#DDDAD2] bg-[#FAF9F6] px-3 text-sm focus:border-[#4355D6] focus:bg-white focus:outline-none"
              />
            </div>
          </div>
        </section>

        {/* Data Transparency & Reset */}
        <section
          aria-label="Privacy and data controls"
          className="rounded-3xl border border-[#E7E5E0] bg-white p-5 sm:p-6"
        >
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 text-[#2D7A56] shrink-0" aria-hidden="true" />
            <div className="flex-1">
              <h2 className="font-display text-base font-semibold text-[#1A1D26]">
                Your data stays in your control
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#5A6070]">
                Your study plan, syllabus status, mock scores, and conversation memory are stored locally in your browser and shared only when you ask PACE for mentoring or replanning.
              </p>

              <div className="mt-4">
                {!confirmReset ? (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-[#E2DFD7] px-4 text-xs font-semibold text-[#B83B4B] hover:bg-[#FDF2F4]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Restart onboarding & clear local data</span>
                  </button>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-medium text-[#B83B4B]">
                      Reset profile, tasks, and chat memory?
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmReset(false);
                        onResetOnboarding();
                      }}
                      className="min-h-[38px] rounded-xl bg-[#B83B4B] px-3.5 text-xs font-semibold text-white"
                    >
                      Yes, reset
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="min-h-[38px] rounded-xl border border-[#DDDAD2] px-3.5 text-xs font-medium text-[#454B59]"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
