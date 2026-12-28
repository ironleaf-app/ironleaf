// What has been sent from these notes, as this PC keeps it, and whose answers each note is showing. Read once, the first
// time a note is opened; everything that works on it (laid.ts) is loaded only for a note that was sent.

import { useSyncExternalStore } from 'react';
import type { CameBack, SendRecord } from '../../../../shared/send-say';
import { docs } from '../../state/docs';
import { getState, showError } from '../../state/store';

let sends = new Map<string, SendRecord>();
let byNote = new Map<string, readonly SendRecord[]>();
/** The notes these were read for: another library's are never shown. */
let readFor = '';
let listening = false;
/** Whose answers a note shows: the send, and the person in it. */
const shown = new Map<string, { id: string; name: string }>();
const listeners = new Set<() => void>();
const NONE: readonly SendRecord[] = [];

function emit(): void {
  byNote = new Map();
  for (const r of [...sends.values()].sort((a, b) => b.sent.localeCompare(a.sent))) byNote.set(r.note, [...(byNote.get(r.note) ?? []), r]);
  for (const fn of listeners) fn();
}

function listen(): void {
  if (listening) return;
  listening = true;
  window.nv.send.onChanged(heard);
  docs.onRename((from, to) => {
    if (![...sends.values()].some((r) => r.note === from || r.note.startsWith(`${from}/`))) return;
    void window.nv.send.moved(from, to).then(read, showError);
  });
}

async function read(): Promise<void> {
  const list = await window.nv.send.list().catch(() => null);
  sends = new Map((list ?? []).map((r) => [r.id, r]));
  emit();
}

/** Reads what this library has out, the first time it is asked. */
function start(): void {
  const vault = getState().vault?.path ?? '';
  if (!vault || readFor === vault) return;
  readFor = vault;
  sends = new Map();
  shown.clear();
  listen();
  void read();
}

export function heard(r: SendRecord): void {
  sends.set(r.id, r);
  emit();
}

export function onSends(fn: () => void): () => void {
  listeners.add(fn);
  start();
  return () => void listeners.delete(fn);
}

export const sendsOf = (path: string): readonly SendRecord[] => byNote.get(path) ?? NONE;
export const sendById = (id: string): SendRecord | undefined => sends.get(id);
export const useSends = (path: string): readonly SendRecord[] => useSyncExternalStore(onSends, () => sendsOf(path));
export const useSend = (id: string): SendRecord | undefined => useSyncExternalStore(onSends, () => sendById(id));

/** Shows one person's answers on their note. */
export function show(r: SendRecord, name: string): void {
  shown.set(r.note, { id: r.id, name });
  emit();
}
export const shownOn = (path: string): { id: string; name: string } | undefined => shown.get(path);

/** Pencils dealt with: said at once here, then kept on this PC. */
export function settle(r: SendRecord, back: CameBack, keys: string[], on = true): void {
  const now = sends.get(r.id) ?? r;
  sends.set(r.id, { ...now, back: now.back.map((b) => (b.person === back.person && b.name === back.name ? { ...b, settled: on ? [...new Set([...b.settled, ...keys])] : b.settled.filter((k) => !keys.includes(k)) } : b)) });
  emit();
  void window.nv.send.settle(r.id, back.person, back.name, keys, on).catch(showError);
}
