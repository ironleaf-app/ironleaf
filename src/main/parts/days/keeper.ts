// What Ironleaf keeps about days for the notes that are open: when lines were written, which lines were put aside, and the
// words a note had when it was checked. One small file in Ironleaf's own folder. Private notes are never in it.

import { promises as fsp } from 'node:fs';
import path from 'node:path';
import { checkedOf, wordsMark } from '../../../shared/checked';
import { plusDays } from '../../../shared/day-count';
import { isoDay, readDay } from '../../../shared/days';
import { isFinished } from '../../../shared/finished';
import { goneIn, type GoneLine, type GoneNote } from '../../../shared/gone-by';
import { madeDay, meetingDay } from '../../../shared/hub';
import { noteKindOf } from '../../../shared/notes-list';
import { isPrivatePath } from '../../../shared/private';
import { isProjectProps, projectOwnsFolder } from '../../../shared/project-file';
import type { NoteMeta } from '../../../shared/types';
import type { NoteDays } from '../../../shared/written-on';
import { writeFileAtomic } from '../../save-guard';
import type { PartHost } from '../host';
import { dayOf, daysOf, firstLook, lookAgain, readLines, sameNote, type Copy, type Entry } from './ledger';

interface Kept {
  v: 1;
  /** The day of the last look through all the notes. */
  looked: string | null;
  notes: Record<string, Entry>;
  /** Lines put aside, by a mark that says nothing of their words: until a day, or for good. */
  aside: Record<string, string | 'never'>;
  /** The words a checked note had, as a mark. */
  checked: Record<string, { on: string; mark: string }>;
}

const EMPTY: Kept = { v: 1, looked: null, notes: {}, aside: {}, checked: {} };
/** More new notes than a person writes between two looks were brought in from somewhere, on days nobody here saw. */
const BROUGHT_IN = 8;
/** Notes read before the rest of the app gets a turn. */
const AT_ONCE = 40;
const turn = () => new Promise<void>((r) => setImmediate(r));

const asideKey = (path: string, key: string) => wordsMark(`${key.startsWith('check\n') ? '' : `${path.toLowerCase()}\n`}${key}`);

export class DayKeeper {
  private kept: Kept = EMPTY;
  private file = '';
  /** The library whose days have been read in. */
  private ready = '';
  private loaded: Promise<void> | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private waiting: NodeJS.Timeout | null = null;
  private born: { at: number; days: Map<string, number> } | null = null;
  private found = new Map<string, { m: number; day: string; links: number; aside: boolean; lines: GoneLine[] }>();

  constructor(private readonly host: PartHost) {}

  private today = () => isoDay(new Date());

  /** Where the days of the library that is open now are kept. */
  private place = () => path.join(this.host.dataDir, 'days', `${this.host.libraryKey()}.json`);

  /** One job at a time, on the notes that are open now. */
  private run<T>(job: () => Promise<T>, none: T): Promise<T> {
    const next = this.queue.then(async () => {
      if (!this.host.root()) return none;
      const file = this.place();
      if (file !== this.file) {
        this.file = file;
        this.found.clear();
        this.loaded = this.load(file);
      }
      await this.loaded;
      this.ready = file;
      return job();
    });
    this.queue = next.catch(() => {});
    return next;
  }

  private async load(file: string): Promise<void> {
    this.kept = structuredClone(EMPTY);
    try {
      const v = JSON.parse(await fsp.readFile(file, 'utf8')) as Partial<Kept>;
      if (v.v === 1) this.kept = { ...this.kept, ...v };
    } catch {
      // None yet, or one that can't be read: it is built again from the notes and their copies.
    }
  }

  /** Soon, and once, for the small things a note teaches while it is written. */
  private saveSoon(): void {
    this.waiting ??= setTimeout(() => {
      this.waiting = null;
      void this.run(() => this.save(), undefined).catch((e) => this.host.log(`Days: ${String(e)}`));
    }, 5000).unref();
  }

  private async save(): Promise<void> {
    await fsp.mkdir(path.dirname(this.file), { recursive: true });
    await writeFileAtomic(this.file, JSON.stringify(this.kept));
  }

  private open = (n: NoteMeta) => !isPrivatePath(n.path) && !this.host.index.isExcluded(n.path);

  /** The day all of a note belongs to: a daily note's, or a meeting's. */
  private oneDay(n: NoteMeta): NoteDays | null {
    const day = (iso: string | null | undefined, how: 'daily' | 'meeting') => (iso ? { all: { from: iso, to: iso, how } } : null);
    if (noteKindOf({ path: n.path, title: n.title, typeId: null, props: n.props }) === 'daily') {
      const name = readDay(n.title);
      return day(name && /\d{4}/.test(n.title) ? isoDay(name) : null, 'daily');
    }
    return day(meetingDay(n, new Date(n.mtime)), 'meeting');
  }

  /** The day a note was made, when it is sure: a file's own birthday is lost each time it is saved whole. */
  private made(n: NoteMeta): string | null {
    const said = madeDay({ props: n.props, mtime: n.mtime });
    if (said) return said;
    if (!n.born || n.mtime - n.born < 5 * 60_000) return null;
    const day = dayOf(n.born, this.today());
    return (this.bornOn().get(day) ?? 0) > BROUGHT_IN ? null : day;
  }

  /** How many files were made each day: a day with a crowd of them is the day they were copied here. */
  private bornOn(): Map<string, number> {
    const at = this.host.index.generation();
    if (this.born?.at !== at) {
      const days = new Map<string, number>();
      for (const n of this.host.index.allMeta()) if (n.born) days.set(dayOf(n.born, this.today()), (days.get(dayOf(n.born, this.today())) ?? 0) + 1);
      this.born = { at, days };
    }
    return this.born.days;
  }

  private async copies(rel: string): Promise<Copy[]> {
    const all = await this.host.recovery.versions(rel).catch(() => []);
    return all.toReversed().map((v) => ({ day: isoDay(new Date(v.time)), text: () => this.host.recovery.read(rel, v.id) }));
  }

  /** Reads one note again when it has changed. `was` is what it was called before, when it has a new name. */
  private async look(n: NoteMeta, was: Entry | undefined, isNew: boolean): Promise<boolean> {
    if (was?.m === n.mtime) {
      if (this.kept.notes[n.path] === was) return false;
      this.kept.notes[n.path] = was;
      return true;
    }
    const text = this.host.index.content(n.path) ?? '';
    const today = this.today();
    const looked = this.kept.looked;
    if (was) {
      const last = dayOf(was.m, today);
      this.kept.notes[n.path] = lookAgain(was, n.mtime, text, looked && looked > last ? looked : last, today);
    } else {
      const since = isNew && looked && dayOf(n.mtime, today) >= looked ? looked : null;
      this.kept.notes[n.path] = await firstLook(n.mtime, text, this.made(n) ?? since, await this.copies(n.path), today);
    }
    return true;
  }

  /** Every note that changed since the last look. */
  private async lookThrough(): Promise<void> {
    const notes = this.host.index.allMeta().filter(this.open);
    const here = new Set(notes.map((n) => n.path));
    const { kept } = this;
    const gone = Object.entries(kept.notes).filter(([p]) => !here.has(p));
    const fresh = notes.filter((n) => !kept.notes[n.path]);
    const few = fresh.length <= BROUGHT_IN;
    let changed = gone.length > 0;
    let read = 0;
    for (const n of notes) {
      // Other notes were opened meanwhile: these are no longer there to read.
      if (this.place() !== this.file) return;
      const known: Entry | undefined = kept.notes[n.path];
      if (known?.m === n.mtime) continue;
      const was = known ?? this.underItsOldName(n, gone);
      changed = (await this.look(n, was, few)) || changed;
      if (++read % AT_ONCE === 0) await turn();
    }
    for (const [p] of gone) {
      delete kept.notes[p];
      delete kept.checked[p];
      this.found.delete(p);
    }
    const today = this.today();
    if (kept.looked !== today) changed = true;
    kept.looked = today;
    if (changed) await this.save();
  }

  /** What is known of a note from before it had this name, taken from those whose names have gone. */
  private underItsOldName(n: NoteMeta, gone: [string, Entry][]): Entry | undefined {
    if (!gone.length) return undefined;
    const at = gone.findIndex(([, e]) => sameNote(e, n.mtime, e.l && e.m !== n.mtime ? readLines(this.host.index.content(n.path) ?? '').leans : []));
    return at < 0 ? undefined : this.renamed(gone.splice(at, 1)[0], n.path);
  }

  private renamed([from, entry]: [string, Entry], to: string): Entry {
    delete this.kept.notes[from];
    if (this.kept.checked[from]) this.kept.checked[to] = this.kept.checked[from];
    delete this.kept.checked[from];
    this.found.delete(from);
    return entry;
  }

  sync = (): Promise<void> => this.run(() => this.lookThrough(), undefined);

  /** What is known of one note, and whether its words changed since it was checked. Somebody has it open, so it doesn't wait
   *  behind a look through all of them. */
  note = (rel: string): Promise<{ days: NoteDays | null; changed: boolean }> => {
    const job = async () => {
      const n = this.host.index.get(rel);
      if (!n || !this.open(n)) return { days: null, changed: false };
      const days = this.oneDay(n);
      if (!days) {
        const { notes } = this.kept;
        const was = notes[rel] ?? this.underItsOldName(n, Object.entries(notes).filter(([p]) => !this.host.index.get(p)));
        if (await this.look(n, was, !!this.kept.looked)) this.saveSoon();
      }
      return { days: days ?? daysOf(this.kept.notes[rel]), changed: this.changedSince(n) };
    };
    return this.host.root() && this.ready === this.place() ? job() : this.run(job, { days: null, changed: false });
  };

  private changedSince(n: NoteMeta): boolean {
    const c = checkedOf(n.props);
    if (!c || c.wrong) return false;
    const then = this.kept.checked[n.path];
    if (then?.on === c.on) return then.mark !== wordsMark(this.host.index.content(n.path) ?? '');
    return dayOf(n.mtime, this.today()) > c.on;
  }

  /** The words a note has as it is checked. Nothing is kept of a private one. */
  checked = (rel: string, on: string, text: string): Promise<void> =>
    this.run(async () => {
      if (isPrivatePath(rel)) return;
      this.kept.checked[rel] = { on, mark: wordsMark(text) };
      await this.save();
    }, undefined);

  /** Puts a line aside until a day, for good, or no longer (null). */
  aside = (rel: string, key: string, until: 'rest' | 'never' | null): Promise<void> =>
    this.run(async () => {
      const mark = asideKey(rel, key);
      if (until) this.kept.aside[mark] = until === 'never' ? 'never' : plusDays(this.today(), 91);
      else delete this.kept.aside[mark];
      await this.save();
    }, undefined);

  /** Every line that has gone by and wasn't put aside, the latest first. */
  gone = (): Promise<GoneLine[]> =>
    this.run(async () => {
      await this.lookThrough();
      const { index } = this.host;
      const today = this.today();
      const over = this.overFolders();
      const out: GoneLine[] = [];
      let read = 0;
      for (const n of index.allMeta()) {
        if (!this.open(n)) continue;
        const e = this.kept.notes[n.path];
        const links = n.mtime < Date.now() - 365 * 86_400_000 ? index.linkCount(n.path) : 0;
        // Most notes say no day at all, and are passed over at once.
        if (!e?.l && !e?.d && links < 3 && !('check again' in n.props) && !('out of date' in n.props)) continue;
        const aside = index.isTemplate(n.path) || over.some((f) => n.path.startsWith(f));
        const known = this.found.get(n.path);
        if (known?.m === n.mtime && known.day === today && known.links === links && known.aside === aside) {
          out.push(...known.lines);
          continue;
        }
        const note: GoneNote = { path: n.path, title: n.label || n.title, text: index.content(n.path) ?? '', props: n.props, changed: dayOf(n.mtime, today), made: this.made(n), links, days: this.oneDay(n) ?? daysOf(e), aside };
        const lines = goneIn(note, today);
        this.found.set(n.path, { m: n.mtime, day: today, links, aside, lines });
        out.push(...lines);
        if (++read % AT_ONCE === 0) await turn();
      }
      return out.filter((l) => !this.isAside(l, today)).sort((a, b) => b.day.localeCompare(a.day));
    }, []);

  private isAside(l: GoneLine, today: string): boolean {
    const until = this.kept.aside[asideKey(l.path, l.key)];
    return !!until && (until === 'never' || until > today);
  }

  /** The folders of projects that are over. */
  private overFolders(): string[] {
    return this.host.index.allMeta().flatMap((n) => (isProjectProps(n.props) && isFinished(n.props.status) && projectOwnsFolder(n.path) ? [n.path.slice(0, n.path.lastIndexOf('/') + 1)] : []));
  }
}
