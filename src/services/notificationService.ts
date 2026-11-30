import { canDeliverProactiveReminder } from '../domain/studySession';
import type { CheckInPreferences } from '../types/pace';

export type NotificationPermissionState = 'unsupported' | 'default' | 'granted' | 'denied';

export interface NotificationCapability {
  supported: boolean;
  permission: NotificationPermissionState;
  supportsClosedBrowserPush: false;
  honestSummary: string;
}

export function getNotificationCapability(): NotificationCapability {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return {
      supported: false,
      permission: 'unsupported',
      supportsClosedBrowserPush: false,
      honestSummary:
        'This browser does not support desktop/system notifications. PACE shows calm reminders inside the app while it is open.',
    };
  }

  const permission = Notification.permission as NotificationPermissionState;
  if (permission === 'granted') {
    return {
      supported: true,
      permission,
      supportsClosedBrowserPush: false,
      honestSummary:
        'Browser alerts are allowed while PACE is open in a browser tab (quiet hours and snooze are always respected). Alerts cannot fire when your browser is closed or offline.',
    };
  }

  if (permission === 'denied') {
    return {
      supported: true,
      permission,
      supportsClosedBrowserPush: false,
      honestSummary:
        'Browser alerts are blocked in browser settings. PACE will continue showing gentle in-app reminders while you study.',
    };
  }

  return {
    supported: true,
    permission: 'default',
    supportsClosedBrowserPush: false,
    honestSummary:
      'Optional browser alerts can gently let you know when a study session or break finishes while PACE is open in another tab. They do not run when the browser is closed.',
  };
}

export async function requestBrowserNotificationPermission(): Promise<NotificationPermissionState> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    const result = await Notification.requestPermission();
    return result as NotificationPermissionState;
  } catch {
    return 'denied';
  }
}

export function deliverBrowserNotificationIfAllowed(params: {
  prefs: CheckInPreferences;
  nowMs: number;
  nowMinutes: number;
  reminderKey: string;
  title: string;
  body: string;
  /** Session/break timer completions ignore the long check-in cooldown but still respect opt-in, quiet hours, snooze, and deduplication */
  ignoreCooldown?: boolean;
}): { delivered: boolean; reason?: string } {
  const { prefs, nowMs, nowMinutes, reminderKey, title, body, ignoreCooldown } = params;

  if (!prefs.browserNotifications) {
    return { delivered: false, reason: 'browser_opt_out' };
  }

  const eligibility = canDeliverProactiveReminder(prefs, nowMs, nowMinutes, reminderKey, {
    ignoreCooldown,
  });
  if (!eligibility.allowed) {
    return { delivered: false, reason: eligibility.reason };
  }

  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { delivered: false, reason: 'unsupported' };
  }

  if (Notification.permission !== 'granted') {
    return { delivered: false, reason: 'permission_not_granted' };
  }

  try {
    new Notification(title, {
      body,
      tag: reminderKey,
      silent: false,
    });
    return { delivered: true };
  } catch {
    return { delivered: false, reason: 'notification_error' };
  }
}
