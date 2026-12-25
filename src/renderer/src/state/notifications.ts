// SPDX-License-Identifier: AGPL-3.0-or-later
// Reactive renderer store for the Unified Notification Center (`notifications:*`).

import { useSyncExternalStore } from 'react';
import type { UnifiedNotification, UnifiedNotificationsView } from '../../../shared/notifications';

const EMPTY: UnifiedNotificationsView = { items: [], unread: 0, groups: [] };

let current: UnifiedNotificationsView = EMPTY;
let failed = false;
let snap: UnifiedNotificationsView & { failed: boolean } = { ...EMPTY, failed: false };
let started = false;
let refreshTimer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function emit(): void {
  snap = { ...current, failed };
  for (const fn of listeners) fn();
}

function apply(next: UnifiedNotificationsView | null | undefined): void {
  if (!next || !Array.isArray(next.items)) {
    if (!failed) {
      failed = true;
      emit();
    }
    return;
  }
  current = next;
  failed = false;
  emit();
}

function onFail(): void {
  if (!failed) {
    failed = true;
    emit();
  }
}

export function refreshNotifications(): void {
  const api = window.nv?.notifications;
  if (!api) return;
  void api.list().then(apply, onFail);
}

function scheduleRefresh(): void {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(refreshNotifications, 600);
}

function subscribe(fn: () => void): () => void {
  if (!started) {
    started = true;
    refreshNotifications();
    window.nv?.notifications?.onChanged?.(apply);
    window.nv?.on?.noticesChanged?.(() => scheduleRefresh());
    window.nv?.on?.vaultChanged?.(() => scheduleRefresh());
    window.addEventListener('focus', refreshNotifications);
  }
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function useNotifications(): UnifiedNotificationsView & { failed: boolean } {
  return useSyncExternalStore(subscribe, () => snap);
}

type Some = readonly Pick<UnifiedNotification, 'id' | 'read'>[];
const idsOf = (of: Some): string[] => of.map((n) => n.id);
/** Asks for a change, and shows the list it leaves. */
async function ask(change: (api: Window['nv']['notifications']) => Promise<UnifiedNotificationsView>): Promise<void> {
  const api = window.nv?.notifications;
  if (!api) return;
  try {
    apply(await change(api));
  } catch {
    onFail();
  }
}
export const readNotifications = (of: Some): Promise<void> => ask((api) => api.read(idsOf(of)));
export const clearNotifications = (of: Some): Promise<void> => ask((api) => api.clear(idsOf(of)));
/** Back as they were before they were read or cleared: on the list, and new if nobody had read them. */
export const putBackNotifications = (of: Some): Promise<void> => ask((api) => api.back(idsOf(of), idsOf(of.filter((n) => !n.read))));
