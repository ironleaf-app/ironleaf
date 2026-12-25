// SPDX-License-Identifier: AGPL-3.0-or-later
// Modular IPC registration for the Unified Notification Center (`notifications:*`).

import type { NotificationCenter } from '../notifications';
import type { IpcHandle } from './omni';

const idsIn = (raw: unknown): string[] => (Array.isArray(raw) ? raw : [raw]).flatMap((x) => (typeof x === 'string' && x.trim() ? [x.trim()] : []));
/** Nothing given means all of them; an empty list means none. */
const someOf = (raw: unknown): string[] | undefined => (Array.isArray(raw) || idsIn(raw).length ? idsIn(raw) : undefined);

export function registerNotificationsIpc(
  handle: IpcHandle,
  center: NotificationCenter,
  emitChanged?: (view: unknown) => void,
): void {
  const told = async (did: Promise<unknown>) => {
    const view = await did;
    emitChanged?.(view);
    return view;
  };
  handle('notifications:list', () => center.list());
  handle('notifications:read', (ids?: unknown) => told(center.markRead(someOf(ids))));
  handle('notifications:clear', (ids?: unknown) => told(center.clear(someOf(ids))));
  handle('notifications:back', (ids: unknown, fresh: unknown) => told(center.back(idsIn(ids), idsIn(fresh))));
}
