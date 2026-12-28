// Which 3.1 task dialog is open (9 Dec 2026): Find tasks (a note, pasted text or a selection) or the day's routine
// (Plan my day, Finish the day). One at a time; components/tasks/TaskDialogs.tsx draws it.

import { useSyncExternalStore } from 'react';

export type TaskDialog =
  | { kind: 'find'; path?: string; title?: string; text: string; selection?: boolean }
  | { kind: 'plan' }
  | { kind: 'shutdown' };

let open: TaskDialog | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function useTaskDialog(): TaskDialog | null {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => open,
  );
}

export function openTaskDialog(d: TaskDialog): void {
  open = d;
  emit();
}

export function closeTaskDialog(): void {
  open = null;
  emit();
}
