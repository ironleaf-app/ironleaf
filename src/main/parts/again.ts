// The next one like it: what comes in step in the notes, whether the next is near, and that one begun when it is asked
// for. Nothing is made until then. What somebody said no to is kept on this PC.

import path from 'node:path';
import { beatWords, beginNext, dayInTitle, isNear, keyOf, runsOf, stepOn, type AgainNote, type Run, type Written } from '../../shared/again';
import { calendarDayOf } from '../../shared/days';
import { isIsoDay, isoOf } from '../../shared/hub';
import { noteKindOf } from '../../shared/notes-list';
import { isPrivatePath } from '../../shared/private';
import type { NoteMeta } from '../../shared/types';
import type { PartHandle, PartHost } from './host';
import { KeptFile } from './kept-file';

export interface NextNote {
  key: string;
  /** "Crew meeting" */
  name: string;
  next: string;
  /** "every week, on a Tuesday" */
  beat: string;
  title: string;
  /** How many are still open from the last. */
  open: string[];
  last: { path: string; title: string };
}
interface Left {
  key: string;
  /** The day it was not wanted for; null: never again. */
  day: string | null;
}
const isLeft = (v: unknown): v is Left => !!v && typeof (v as Left).key === 'string' && ((v as Left).day === null || isIsoDay((v as Left).day!));
const MOST = 200;

export function registerAgain(handle: PartHandle, host: PartHost): void {
  const kept = new KeptFile<Left[]>(() => path.join(host.dataDir, 'again', `${host.libraryKey()}.json`), (v) => (Array.isArray(v) ? v.filter(isLeft) : []));
  const { index } = host;
  const mine = (m: NoteMeta): boolean => !isPrivatePath(m.path) && !index.isExcluded(m.path) && !host.isTemplate(m.path) && /\.md$/i.test(m.path);
  const dayOf = (m: NoteMeta): string | null => {
    for (const k of ['date', 'day', 'when', 'held']) {
      const day = calendarDayOf(m.props[k]);
      if (day) return day;
    }
    const said = /\d/.test(m.title) ? dayInTitle(m.title, isoOf(m.mtime)) : null;
    // "Site visit 4" with no day anywhere: the day it was made.
    return said?.day ?? (/\d\s*$/.test(m.title) && m.born ? isoOf(m.born) : null);
  };
  const all = (): AgainNote[] => index.allMeta().flatMap((m) => {
    // A day's own note has its own way of beginning, a project or a person is not one of a run, and a meeting that belongs
    // to a series is set out by it.
    if (!mine(m) || m.props.series || /^(?:project|person|people|list|company|organisation|meeting-series)$/i.test(String(m.props.type ?? ''))) return [];
    if (noteKindOf({ path: m.path, title: m.title, typeId: null, props: m.props }) === 'daily') return [];
    const day = dayOf(m);
    return day ? [{ path: m.path, title: m.title, day }] : [];
  });
  const written = (notes: readonly AgainNote[]): Written[] => notes.slice(-4).flatMap((n) => {
    const text = index.content(n.path);
    return text === undefined ? [] : [{ ...n, text }];
  });
  const today = () => isoOf(Date.now());

  handle('again:due', async (): Promise<NextNote[]> => {
    if (!host.root()) return [];
    const near = runsOf(all(), today()).filter((r) => isNear(r, today()));
    if (!near.length) return [];
    const left = await kept.read();
    return near.filter((r) => !left.some((l) => l.key === r.key && (l.day === null || l.day === r.next))).slice(0, 6).flatMap((r): NextNote[] => {
      const from = written(r.notes);
      if (!from.length) return [];
      const b = beginNext(r, from);
      const last = from.at(-1)!;
      return [{ key: r.key, name: r.name, next: r.next, beat: beatWords(r), title: b.title, open: b.open, last: { path: last.path, title: last.title } }];
    });
  });

  /** Begins the next of a run, or of whatever a note is one of. */
  handle('again:start', async (raw): Promise<{ path: string; made: boolean; from: number; open: number }> => {
    await host.mayWrite();
    const o = raw as { key?: string; path?: string };
    const notes = all();
    let run: Pick<Run, 'next' | 'notes'> | undefined;
    if (o.key) run = runsOf(notes, today()).find((r) => r.key === o.key);
    else if (o.path && !isPrivatePath(o.path)) {
      const m = index.get(o.path);
      if (!m) throw new Error('That note isn’t there any more.');
      const me: AgainNote = { path: m.path, title: m.title, day: dayOf(m) ?? isoOf(m.born ?? m.mtime) };
      const key = keyOf(me)?.key;
      run = runsOf(notes, today()).find((r) => r.key === key);
      if (!run) {
        const like = notes.filter((n) => n.path !== me.path && !!key && keyOf(n)?.key === key).concat(me).sort((a, b) => a.day.localeCompare(b.day));
        run = { notes: like, next: today() };
      } else if (!isNear(run as Run, today())) run = { ...run, next: stepOn(run as Run, run.notes.at(-1)!.day) };
    }
    if (!run) throw new Error('There is nothing here to begin the next one from.');
    const from = written(run.notes);
    if (!from.length) throw new Error('The last one can’t be read just now.');
    const b = beginNext(run, from);
    const there = `${b.folder ? `${b.folder}/` : ''}${b.title}.md`;
    if (index.has(there)) return { path: there, made: false, from: 0, open: 0 };
    const to = await host.freePath(b.folder, b.title);
    await host.write(to, b.text);
    return { path: to, made: true, from: from.length, open: b.open.length };
  });
  handle('again:undo', async (rel, text) => {
    // Only while it is just as it was begun.
    if (typeof rel !== 'string' || index.content(rel) !== text) throw new Error('It has been written in since, so it was kept.');
    await host.remove(rel);
  });
  handle('again:leave', async (key, day) => {
    if (typeof key !== 'string') return;
    await kept.change((was) => [{ key, day: typeof day === 'string' && isIsoDay(day) ? day : null }, ...was.filter((l) => l.key !== key)].slice(0, MOST));
  });
}
