// The day's story and On this day, on the main side (3.1 wave C, 9 Dec 2026; src/shared/day-story.ts says what they
// show). The story is the hub's day (src/main/hub.ts) with the journal: as a note changes, the tasks it ticked and the
// time it changed are noted under the day, in .neuralvault/day-story.json inside the vault, so a day keeps its ticks
// and changes after the note changes again. The journal watches the index's own writes (every save, sync and outside
// change goes through VaultIndex.set), never reads the disk for it, and notes nothing while a vault is first read.

import { promises as fsp } from 'node:fs';
import path from 'node:path';
import type { HubDay } from '../shared/hub';
import { addDays, dateOf, isIsoDay, isoOf } from '../shared/hub';
import type { Finished, PastWork } from '../shared/pace';
import { buildStory, doneOnDay, doneSince, JOURNAL_DAYS, journalAdd, pastDay, pastDays, readJournal, tickedBetween, type DayStory, type Journal, type PastDay } from '../shared/day-story';
import { addWritten, writtenBetween, writtenSince } from '../shared/day-written';
import { isPrivatePath } from '../shared/private';
import type { VaultIndex } from './indexer';

export const DAY_STORY_FILE = '.neuralvault/day-story.json';
/** More new notes than this in a moment weren't written by hand. */
const MADE_AT_ONCE = 8;

export interface DayStoryDeps {
  handle(channel: string, fn: (...args: any[]) => unknown): void;
  index: VaultIndex;
  /** The vault's folder, or null with none open. */
  root(): string | null;
  /** One day's hub (Hub.day). */
  day(iso: string): HubDay;
  /** The day's note's place (Settings › Today and calendars). */
  dailyPath(day: Date): string;
  now?(): number;
  log?(message: string): void;
  /** The project a note belongs to (its file), when it does. */
  projectOf?(): (path: string) => string | null;
}

export class DayStoryService {
  private journal: Journal = {};
  private loadedFor: string | null = null;
  /** The read of `loadedFor`'s journal, while it is under way (a second caller waits for it, never sees it empty). */
  private loading: Promise<void> | null = null;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private dirty = false;
  private made: { rel: string; came: string[] }[] = [];
  private madeTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private deps: DayStoryDeps) {}

  private now(): number {
    return this.deps.now ? this.deps.now() : Date.now();
  }

  /** The journal for the open vault, read once per vault. A switch of vault first writes what the last vault noted
   *  into that vault's own folder (3.1 review, 9 Dec 2026: it once went into the next vault's). */
  async load(): Promise<void> {
    const root = this.deps.root();
    if (!root) return;
    if (this.loadedFor === root) return this.loading ?? undefined;
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    if (this.loadedFor && this.dirty) void this.save();
    this.loadedFor = root;
    this.journal = {};
    this.dirty = false;
    const job = (async () => {
      try {
        const read = readJournal(JSON.parse(await fsp.readFile(path.join(root, DAY_STORY_FILE), 'utf8')));
        if (this.loadedFor === root) this.journal = read;
      } catch {
        // No journal yet: it starts today.
      }
    })();
    this.loading = job;
    await job;
    if (this.loading === job) this.loading = null;
  }

  /** A note changed: its ticks, the tasks written in it and its time go into today's page of the journal. */
  noteChanged(rel: string, before: string, after: string, at = this.now()): void {
    if (before === after || isPrivatePath(rel) || rel.startsWith('.')) return;
    const ticked = tickedBetween(before, after);
    const written = writtenBetween(before, after);
    const root = this.deps.root();
    // The vault's journal read first (a switch of vault starts from that vault's own).
    void this.load().then(() => {
      if (!root || this.loadedFor !== root) return;
      this.journal = addWritten(journalAdd(this.journal, { path: rel, at, ticked }), { path: rel, at, ...written });
      this.dirty = true;
      this.scheduleSave();
    });
  }

  /** A note not seen before. Made this minute, the tasks in it were written today; a lot of them at once are an import, or
   *  notes being read for the first time, and say nothing about the day. */
  noteMade(rel: string, text: string, born = 0): void {
    if (Math.abs(this.now() - born) > 60_000 || isPrivatePath(rel) || rel.startsWith('.')) return;
    const { came } = writtenBetween('', text);
    this.made.push({ rel, came });
    this.madeTimer ??= setTimeout(() => {
      this.madeTimer = null;
      const made = this.made.splice(0).filter((m) => m.came.length);
      if (!made.length || made.length > MADE_AT_ONCE) return;
      const root = this.deps.root();
      void this.load().then(() => {
        if (!root || this.loadedFor !== root) return;
        for (const m of made) this.journal = addWritten(this.journal, { path: m.rel, at: this.now(), came: m.came, went: [] });
        this.dirty = true;
        this.scheduleSave();
      });
    }, 1500);
    this.madeTimer.unref?.();
  }

  private scheduleSave(): void {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      void this.save();
    }, 2000);
    this.saveTimer.unref?.();
  }

  /** The journal written into the vault it was read from (never the one open now, should that differ). */
  async save(): Promise<void> {
    if (!this.loadedFor || !this.dirty) return;
    const file = path.join(this.loadedFor, DAY_STORY_FILE);
    const days = this.journal;
    this.dirty = false;
    try {
      await fsp.mkdir(path.dirname(file), { recursive: true });
      const tmp = `${file}.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`;
      await fsp.writeFile(tmp, JSON.stringify({ version: 1, days }), 'utf8');
      await fsp.rename(tmp, file);
    } catch (err) {
      this.deps.log?.(`day story: could not keep the journal (${err instanceof Error ? err.message : String(err)})`);
    }
  }

  /** What the journal holds (for tests). */
  journalNow(): Journal {
    return this.journal;
  }

  private titleOf = (p: string): string | null => {
    const m = this.deps.index.get(p);
    return m ? m.label || m.title : null;
  };

  /** A day's note: where Settings say, else a note named for the day elsewhere (an older daily folder). */
  private dailyOf(iso: string, configured: string): string | null {
    const index = this.deps.index;
    if (index.has(configured)) return configured;
    const found = index.resolve(iso);
    return found && (found.split('/').pop() ?? '').replace(/\.md$/i, '') === iso ? found : null;
  }

  /** One day's story. */
  async story(iso: string): Promise<DayStory> {
    await this.load();
    if (!isIsoDay(iso)) iso = isoOf(this.now());
    const hub = this.deps.day(iso);
    const index = this.deps.index;
    const dailyAt = this.dailyOf(iso, hub.daily.path);
    const dailyMeta = dailyAt ? index.get(dailyAt) : undefined;
    // Made: when the file was made, on that day (the hub keeps the last change).
    const made = hub.made.map((n) => {
      const born = index.get(n.path)?.born;
      return { ...n, at: born && isoOf(born) === iso ? born : n.at };
    });
    const doneMarks: { path: string; title: string; words: string; line: number }[] = [];
    for (const m of index.allMeta()) {
      if (isPrivatePath(m.path)) continue;
      const content = index.content(m.path);
      if (!content) continue;
      for (const t of doneOnDay(content, iso)) doneMarks.push({ path: m.path, title: m.label || m.title, ...t });
    }
    return buildStory({
      iso,
      // An empty day's note (made, nothing in it yet) is not writing.
      daily: { path: dailyAt ?? hub.daily.path, exists: !!dailyAt && !!index.content(dailyAt)?.trim(), ...(dailyMeta ? { at: dailyMeta.mtime, title: 'The day’s note' } : {}) },
      meetings: hub.meetings,
      made,
      changed: hub.changed,
      linked: hub.linked,
      saved: hub.saved,
      ...(this.journal[iso] ? { journal: this.journal[iso] } : {}),
      doneMarks,
      titleOf: this.titleOf,
    });
  }

  /** On this day: a month ago and one, two and three years ago, the days with something in them. */
  async past(iso: string): Promise<PastDay[]> {
    await this.load();
    if (!isIsoDay(iso)) iso = isoOf(this.now());
    const out: PastDay[] = [];
    for (const ref of pastDays(iso)) {
      const story = await this.story(ref.iso);
      const dailyPath = this.dailyOf(ref.iso, this.deps.dailyPath(dateOf(ref.iso)));
      const text = dailyPath ? (this.deps.index.content(dailyPath) ?? '') : null;
      const day = pastDay(ref, story, text, dailyPath ?? '');
      if (day) out.push(day);
    }
    return out;
  }

  /** What was finished in the last `days` days, and how much was written, for the figures that draw how work is going.
   *  A tick the journal saw and the same one marked in the note ("✅ day") count once. */
  async finished(days: number): Promise<PastWork> {
    await this.load();
    const today = isoOf(this.now());
    const from = addDays(today, -Math.max(7, Math.min(JOURNAL_DAYS, Math.round(days) || 0)));
    const index = this.deps.index;
    const projectOf = this.deps.projectOf?.() ?? (() => null);
    const seen = new Set<string>();
    const out: Finished[] = [];
    const add = (iso: string, path: string, words: string, at?: number) => {
      const key = `${path}\n${words}\n${iso}`;
      if (!words || seen.has(key) || !index.has(path)) return;
      seen.add(key);
      out.push({ iso, path, project: projectOf(path), words, ...(at && { at }) });
    };
    const wrote: PastWork['wrote'] = {};
    const added: Finished[] = [];
    for (const [iso, day] of Object.entries(this.journal)) {
      if (iso < from || iso > today) continue;
      for (const t of day.ticked) add(iso, t.path, t.words, t.at);
      for (const t of day.written ?? []) if (index.has(t.path)) added.push({ iso, path: t.path, project: projectOf(t.path), words: t.words });
      if (day.changed.length) wrote[iso] = day.changed.length;
    }
    for (const m of index.allMeta()) {
      if (isPrivatePath(m.path)) continue;
      const content = index.content(m.path);
      if (content) for (const t of doneSince(content, from)) if (t.iso <= today) add(t.iso, m.path, t.words);
    }
    out.sort((a, b) => a.iso.localeCompare(b.iso));
    const since = [Object.keys(this.journal).sort()[0], out[0]?.iso].filter(Boolean).sort()[0] ?? null;
    const noted = writtenSince(this.journal);
    return { since: since && since < from ? from : since, finished: out, wrote, ...(noted && { added: { since: noted < from ? from : noted, tasks: added.sort((a, b) => a.iso.localeCompare(b.iso)) } }) };
  }
}

/** The day's story wired in: its calls, and the journal watching the index's writes. */
export function registerDayStory(deps: DayStoryDeps): DayStoryService {
  const service = new DayStoryService(deps);
  const index = deps.index;
  // Every note change reaches the index through set(): the content before is still there to compare against. A note
  // with nothing before (a vault being read, a new note) is not a change, though a new one may bring tasks.
  const set = index.set.bind(index);
  index.set = (rel: string, content: string, mtime: number, size: number, born?: number): void => {
    const before = index.content(rel);
    set(rel, content, mtime, size, born);
    if (before !== content) {
      try {
        if (before === undefined) service.noteMade(rel, content, born);
        else service.noteChanged(rel, before, content);
      } catch (err) {
        deps.log?.(`day story: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  };
  deps.handle('dayStory:get', (iso: unknown) => service.story(String(iso ?? '')));
  deps.handle('dayStory:past', (iso: unknown) => service.past(String(iso ?? '')));
  deps.handle('dayStory:finished', (days: unknown) => service.finished(Number(days) || 182));
  return service;
}
