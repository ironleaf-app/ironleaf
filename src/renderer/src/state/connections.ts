// SPDX-License-Identifier: AGPL-3.0-or-later
// The Outlook and Google Calendar connections as the window knows them (4.0; src/main/connect/): which are signed in,
// read once and kept up to date when the main side says something changed, for the actions that put a task or a
// meeting on a calendar. No token ever comes here.

import { useEffect, useState } from 'react';
import type { ConnectView } from '../../../main/connect/service';
import { showError, toast } from './store';

let kept: ConnectView[] | null = null;
let asking: Promise<ConnectView[]> | null = null;
let again = false;
const listeners = new Set<(v: ConnectView[]) => void>();
let subscribed = false;

const tell = (v: ConnectView[]) => {
  kept = v;
  for (const l of listeners) l(v);
};

/** One read at a time; a change said meanwhile is read after it. */
export function loadConnections(): Promise<ConnectView[]> {
  if (asking) return (again = true), asking;
  asking = Promise.resolve(window.nv.connect?.list?.())
    .then((v) => (Array.isArray(v) ? v : []))
    .catch(() => [] as ConnectView[])
    .then((v) => {
      tell(v);
      return v;
    })
    .finally(() => {
      asking = null;
      if (!again) return;
      again = false;
      void loadConnections();
    });
  return asking;
}

/** Settings' own answers keep everyone else up to date too. */
export const setConnections = (v: ConnectView[]): void => tell(v);

export function useConnections(): ConnectView[] | null {
  const [v, setV] = useState<ConnectView[] | null>(kept);
  useEffect(() => {
    listeners.add(setV);
    if (!subscribed) {
      subscribed = true;
      window.nv.connect?.onChanged?.(() => void loadConnections());
    }
    if (!kept) void loadConnections();
    return () => {
      listeners.delete(setV);
    };
  }, []);
  return v;
}

/** The connections signed in now (Outlook first). */
export const connectedOf = (v: ConnectView[] | null): ConnectView[] => (v ?? []).filter((c) => c.status === 'connected');

/** "Outlook" or "Google Calendar", for actions. */
export const calendarName = (c: Pick<ConnectView, 'provider'>): string => (c.provider === 'microsoft' ? 'Outlook' : 'Google Calendar');

/** A task or meeting put on a connected calendar, said in a line. */
export async function putOnCalendar(args: Parameters<Window['nv']['connect']['put']>[0]): Promise<void> {
  try {
    const r = await window.nv.connect.put(args);
    toast(r.words);
  } catch (err) {
    showError(err);
  }
}
