// System notifications that never hold the app (3.1 QA, 10 Dec 2026). On Linux, Electron shows a notification by
// calling the desktop's notification service over D-Bus and waits for the answer on the main thread. Where the
// service is listed but never comes up (a daemon installed for another desktop, or one that hangs), each show held
// the whole app for 25 s or more (the bus's start timeout, asked several times over), and a few reminders in a row
// left it not responding. Notification.isSupported() says yes there all the same.
//
// So on Linux the service itself is asked once, in a separate process with a short wait, before the first
// notification; the answer is kept (a "no" is asked again after a while), and any show that still took long turns
// them off for that while. Where nothing takes them, the caller keeps its in-app notice (the bell) instead.
// No Electron in this file (tests/desktop-notify-31.test.mjs drives it with stand-ins); app.ts and tray.ts pass
// Electron's Notification in.

import { execFile } from 'node:child_process';

const SERVICE = 'org.freedesktop.Notifications';
const SERVICE_PATH = '/org/freedesktop/Notifications';
/** How long the notification service has to answer (a daemon the bus starts on demand is up well within it). */
export const ASK_MS = 4000;
/** A "nothing takes notifications here" is asked again after this long (a desktop may come up later). */
export const ASK_AGAIN_MS = 10 * 60_000;
/** A show that held the main thread this long means the service stopped answering: none shown for a while (a
 *  first show on a busy machine can take a second or two; a service that never answers holds it 25 s). */
export const SLOW_SHOW_MS = 5000;

/** Linux: asks the notification service for its name, in a separate process (gdbus, else dbus-send), waiting at most
 *  `timeoutMs`. True when it answered; false when it did not (not there, failed to start, or too slow); null when
 *  there was no tool to ask with. Never blocks the main thread. */
export function askNotificationService(timeoutMs = ASK_MS, env: NodeJS.ProcessEnv = process.env): Promise<boolean | null> {
  const secs = String(Math.max(1, Math.ceil(timeoutMs / 1000)));
  const asks: [string, string[]][] = [
    ['gdbus', ['call', '--session', '--timeout', secs, '--dest', SERVICE, '--object-path', SERVICE_PATH, '--method', `${SERVICE}.GetServerInformation`]],
    ['dbus-send', ['--session', '--print-reply', `--reply-timeout=${timeoutMs}`, `--dest=${SERVICE}`, SERVICE_PATH, `${SERVICE}.GetServerInformation`]],
  ];
  const ask = (i: number): Promise<boolean | null> =>
    new Promise((resolve) => {
      if (i >= asks.length) return resolve(null);
      try {
        execFile(asks[i][0], asks[i][1], { timeout: timeoutMs + 1000, windowsHide: true, env }, (err) => {
          // Only a missing tool moves on to the next one: a tool that ran and got no answer is the answer.
          if (err && (err as NodeJS.ErrnoException).code === 'ENOENT') return resolve(ask(i + 1));
          resolve(!err);
        });
      } catch {
        resolve(ask(i + 1));
      }
    });
  return ask(0);
}

export interface NotifyCheckParts {
  platform: string;
  /** Electron's Notification.isSupported(). */
  supported(): boolean;
  /** Linux: the notification service asked (askNotificationService). */
  ask(): Promise<boolean | null>;
  now?(): number;
  log?(m: string): void;
}

export interface NotifyCheck {
  /** Whether a system notification may be shown now without holding the app. */
  works(): Promise<boolean>;
  /** How long a show held the main thread (ms): a slow one turns notifications off for a while. */
  took(ms: number): void;
}

/** The one answer, kept: asked once (one question in flight however many notifications wait on it). */
export function notifyCheck(parts: NotifyCheckParts): NotifyCheck {
  const now = parts.now ?? Date.now;
  const log = (m: string) => {
    try {
      parts.log?.(m);
    } catch {
      // Nowhere to say it.
    }
  };
  const supported = (): boolean => {
    try {
      return parts.supported();
    } catch {
      return false;
    }
  };
  let known: boolean | null = null;
  let at = 0;
  let asking: Promise<boolean> | null = null;
  return {
    works() {
      if (parts.platform !== 'linux') return Promise.resolve(supported());
      if (known === true) return Promise.resolve(true);
      if (known === false && now() - at < ASK_AGAIN_MS) return Promise.resolve(false);
      if (!asking) {
        const settle = (answer: boolean | null): boolean => {
          known = answer === true && supported();
          at = now();
          asking = null;
          if (!known) log(answer === null ? 'Ironleaf: no D-Bus tool to ask whether notifications work here, so reminders stay in the bell.' : 'Ironleaf: nothing on this desktop answers for notifications, so reminders stay in the bell.');
          return known;
        };
        asking = parts.ask().then(settle, () => settle(false));
      }
      return asking;
    },
    took(ms) {
      if (parts.platform !== 'linux' || ms < SLOW_SHOW_MS || known === false) return;
      known = false;
      at = now();
      log(`Ironleaf: a notification held the app for ${Math.round(ms)} ms, so notifications stay in the bell for a while.`);
    },
  };
}

/** Electron's Notification, as far as it is used here. */
export interface NotificationMaker {
  isSupported(): boolean;
  new (o: { title: string; body: string; icon?: string }): { on(event: 'click', listener: () => void): unknown; show(): void };
}

export interface DesktopNotice {
  title: string;
  body: string;
  icon?: string;
  onClick?: () => void;
}

/** Shows a system notification when one may be shown without holding the app; resolves whether it was shown. */
export async function showWith(check: NotifyCheck, N: NotificationMaker, o: DesktopNotice, clock: () => number = Date.now): Promise<boolean> {
  if (!(await check.works())) return false;
  try {
    const n = new N({ title: o.title, body: o.body, ...(o.icon ? { icon: o.icon } : {}) });
    if (o.onClick) n.on('click', o.onClick);
    const t = clock();
    n.show();
    check.took(clock() - t);
    return true;
  } catch {
    return false;
  }
}

let shared: NotifyCheck | null = null;
const sharedCheck = (N: NotificationMaker, log?: (m: string) => void): NotifyCheck =>
  (shared ??= notifyCheck({ platform: process.platform, supported: () => N.isSupported(), ask: () => askNotificationService(), log }));

/** The app's one way to show a system notification (reminders, appointments, the tray): false when it was not shown,
 *  so the caller keeps its in-app notice. */
export function showDesktopNotification(N: NotificationMaker, o: DesktopNotice, log?: (m: string) => void): Promise<boolean> {
  return showWith(sharedCheck(N, log), N, o);
}

/** Whether a system notification would be shown now (asked once, kept). */
export function desktopNotificationsWork(N: NotificationMaker, log?: (m: string) => void): Promise<boolean> {
  return sharedCheck(N, log).works();
}
