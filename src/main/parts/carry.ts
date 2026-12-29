// Carry it through: a day that moved in one note, or a figure that changed, and the other places that still say the old one. Every write passes here;
// when the writing rests, what moved is found, then where else it is said. Nothing is changed until it is asked for, and
// then each line only if it still says what was shown.

import path from 'node:path';
import { carryOf, isSure, movedIn, putChanges, type Carry, type CarryChange, type Moved } from '../../shared/carry';
import { carryFigure, figuresMovedIn, type FigureNote } from '../../shared/carry/figures';
import { isEmailProps } from '../../shared/email-note';
import { isIsoDay, isoOf, meetingDay } from '../../shared/hub';
import { isoDay, readDay } from '../../shared/days';
import { noteKindOf } from '../../shared/notes-list';
import type { NoteMeta } from '../../shared/types';
import { isPrivatePath } from '../../shared/private';
import type { VersionAuthor } from '../../shared/versions';
import { projectOfNote } from '../one-task';
import type { PartHandle, PartHost } from './host';
import { KeptFile } from './kept-file';

/** How long after a change the notes are looked through: a press is done at once, typing goes on. */
const AFTER_A_PRESS = 350;
const AFTER_TYPING = 2600;
/** More notes than a person changes in that time were changed by something else: a tidy, a bring-in, a sync. */
const BY_HAND = 3;
/** Kept until it is settled, for this long, and this many. */
const KEPT_DAYS = 14;
const MOST = 12;

interface Waiting extends Moved {
  on: string;
}
const isWaiting = (v: unknown): v is Waiting => {
  const w = v as Waiting;
  return !!w && typeof w.path === 'string' && typeof w.words === 'string' && isIsoDay(w.on) && (w.kind === 'figure' ? /\d/.test(String(w.from)) && /\d/.test(String(w.to)) : isIsoDay(w.from) && isIsoDay(w.to) && (w.kind === 'line' || w.kind === 'project')) && (w.line === undefined || typeof w.line === 'string');
};
/** The day a note is a record of: a meeting's, or a daily note's. */
export const recordDay = (m: NoteMeta): string | null => {
  const met = meetingDay(m, new Date(m.mtime));
  if (met || !/\d{4}/.test(m.title) || noteKindOf({ path: m.path, title: m.title, typeId: null, props: m.props }) !== 'daily') return met;
  const day = readDay(m.title);
  return day && isoDay(day);
};
const sameMove = (a: Moved, b: Moved) => a.path === b.path && a.words === b.words;

export interface CarryPart {
  wrote(rel: string, before: string | undefined, after: string, by?: VersionAuthor, typed?: boolean): void;
}

export function registerCarry(handle: PartHandle, host: PartHost): CarryPart {
  const kept = new KeptFile<Waiting[]>(() => path.join(host.dataDir, 'carry', `${host.libraryKey()}.json`), (v) => (Array.isArray(v) ? v.filter(isWaiting) : []));
  const today = () => isoOf(Date.now());

  const look = (moved: Moved): Carry => {
    const { index } = host;
    const rels = index.relations();
    const project = projectOfNote(index, moved.path, rels);
    const links = new Set([...index.backlinks(moved.path).map((l) => l.source), ...index.outgoing(moved.path).flatMap((l) => (l.resolved ? [l.resolved] : []))]);
    const notes: FigureNote[] = [];
    for (const m of index.allMeta()) {
      const text = isPrivatePath(m.path) || index.isExcluded(m.path) || host.isTemplate(m.path) ? undefined : index.content(m.path);
      if (text === undefined) continue;
      notes.push({ path: m.path, title: m.label || m.title, text, day: recordDay(m), near: !!project && projectOfNote(index, m.path, rels) === project, linked: links.has(m.path), letter: isEmailProps(m.props) });
    }
    return moved.kind === 'figure' ? carryFigure(moved, notes, today()) : carryOf(moved, notes, today());
  };

  const isRecord = (rel: string): boolean => { const m = host.index.get(rel); const day = m && recordDay(m); return !!m && (isEmailProps(m.props) || (!!day && day < today())); };

  /** `at`: when the first change to that note was written. */
  const waiting = new Map<string, { before: string; after: string; at: number }>();
  /** Notes being changed by what is carried: not themselves moves to carry. */
  const own = new Set<string>();
  let timer: NodeJS.Timeout | null = null;
  let latest: Carry[] = [];
  const found = async () => {
    timer = null;
    const notes = [...waiting];
    waiting.clear();
    if (!notes.length || notes.length > BY_HAND || !host.root()) return;
    const had = await kept.read();
    const moves = notes.flatMap(([rel, t]) => [
      ...movedIn(rel, t.before, t.after, today()),
      // A day's record is what was said that day: a figure put right in it is that record's own. One typed a digit at a time,
      // with a rest between, moved from what it was before the first.
      ...(isRecord(rel) ? [] : figuresMovedIn(rel, t.before, t.after, today()).map((m) => { const was = had.find((w) => sameMove(w, m) && w.kind === 'figure' && w.to === m.from); return was && was.on === today() ? { ...m, from: was.from } : m; })),
    ]).filter((m) => m.from !== m.to);
    // A whole list moved along at once is a plan made again, not a day to chase.
    if (!moves.length || moves.length > BY_HAND) return;
    const all = moves.map(look);
    const open = all.filter((c) => c.places.some(isSure));
    await kept.change((was) => [...open.map((c) => ({ ...c.moved, on: today() })), ...was.filter((w) => !moves.some((m) => sameMove(m, w)))].slice(0, MOST));
    latest = open;
    // When what moved was written, not whatever else was written near it: a message said before that is about something else.
    const at = Math.min(...notes.filter(([rel]) => open.some((c) => c.moved.path === rel)).map(([, t]) => t.at));
    if (open.length) host.send('carry:found', at);
    host.send('carry:changed');
  };

  handle('carry:waiting', async (): Promise<Carry[]> => {
    if (!host.root()) return [];
    const all = (await kept.read()).filter((w) => (Date.parse(today()) - Date.parse(w.on)) / 864e5 <= KEPT_DAYS && host.index.has(w.path));
    return all.map(({ on: _, ...m }) => look(m)).filter((c) => c.places.some(isSure));
  });
  handle('carry:latest', () => latest);
  handle('carry:leave', async (raw) => {
    const m = raw as Moved;
    await kept.change((was) => was.filter((w) => !sameMove(w, m)));
    host.send('carry:changed');
  });
  handle('carry:put', async (raw): Promise<{ did: CarryChange[]; left: number }> => {
    await host.mayWrite();
    const changes = (Array.isArray(raw) ? raw : []).filter((c): c is CarryChange => !!c && typeof c.path === 'string' && typeof c.text === 'string' && typeof c.next === 'string' && Number.isInteger(c.line)).slice(0, 2000);
    const did: CarryChange[] = [];
    for (const rel of new Set(changes.map((c) => c.path))) {
      const text = isPrivatePath(rel) ? undefined : host.index.content(rel);
      if (text === undefined) continue;
      const put = putChanges(text, changes.filter((c) => c.path === rel));
      if (!put.did.length) continue;
      own.add(rel);
      try {
        await host.write(rel, put.text);
        did.push(...put.did);
      } catch (e) {
        host.log(`Carry: ${String(e)}`);
      } finally {
        own.delete(rel);
      }
    }
    host.send('carry:changed');
    return { did, left: changes.length - did.length };
  });

  return {
    wrote(rel, before, after, by, typed) {
      if (own.has(rel) || before === undefined || before === after || !/\.md$/i.test(rel) || isPrivatePath(rel) || (by && by !== 'you')) return;
      const had = waiting.get(rel);
      waiting.set(rel, { before: had?.before ?? before, after, at: had?.at ?? Date.now() });
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void found().catch((e) => host.log(`Carry: ${String(e)}`)), typed ? AFTER_TYPING : AFTER_A_PRESS);
      timer.unref();
    },
  };
}
