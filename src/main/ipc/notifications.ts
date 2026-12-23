// SPDX-License-Identifier: AGPL-3.0-or-later
// Modular IPC registration for the Unified Notification Center (`notifications:*`).

import type { NotificationCenter } from '../notifications';
import type { IpcHandle } from './omni';

export function registerNotificationsIpc(
  handle: IpcHandle,
  center: NotificationCenter,
  emitChanged?: (view: unknown) => void,
): void {
  handle('notifications:list', () => center.list());

  handle('notifications:read', async (id?: unknown) => {
    const view = await center.markRead(typeof id === 'string' && id.trim() ? id.trim() : undefined);
    emitChanged?.(view);
    return view;
  });

  handle('notifications:clear', async (id?: unknown) => {
    const view = await center.clear(typeof id === 'string' && id.trim() ? id.trim() : undefined);
    emitChanged?.(view);
    return view;
  });
}
