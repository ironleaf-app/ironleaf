// What the app itself has to say (reminders due, an answer finished): one list, read by Today, the team's inbox and
// the band.

import { useSyncExternalStore } from 'react';
import type { NoticesView } from '../../../shared/notices';
import { refreshNotifications } from './notifications';

let view: NoticesView = { items: [], unread: 0 };
// A failed load keeps the last-known list and says so (9.2 uplift F100), never "Nothing waiting".
let failed = false;
let snap: NoticesView & { failed: boolean } = { ...view, failed: false };
const listeners = new Set<() => void>();
let started = false;
const tell = () => {
  snap = { ...view, failed };
  for (const fn of listeners) fn();
};
const set = (next: NoticesView | null | undefined) => {
  if (!next || !Array.isArray(next.items)) {
    if (!failed) {
      failed = true;
      tell();
    }
    return;
  }
  view = next;
  failed = false;
  tell();
};
const fail = () => {
  failed = true;
  tell();
};
const refresh = () => {
  void window.nv.notices.list().then(set, fail);
  refreshNotifications();
};
function subscribe(fn: () => void) {
  if (!started) {
    started = true;
    refresh();
    window.nv.on.noticesChanged(set);
    window.addEventListener('focus', refresh);
  }
  listeners.add(fn);
  return () => void listeners.delete(fn);
}
/** Today's the former host app rows read the bell's own store (9 Nov 2026, t53-today-needs-you: one list, so
 *  Today and the bell agree), and read it fresh when Today opens. */
export function useNotices() {
  return useSyncExternalStore(subscribe, () => snap);
}
