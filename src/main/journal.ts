// The journal on the main side (3.1 wave B, #20; src/shared/journal.ts says what it is). Its prompts are kept in the
// vault (.neuralvault/journal.json) so they travel with the notes; the days are read from the day notes the index
// already holds. Local only: nothing here touches the network.

import { promises as fsp } from 'node:fs';
import path from 'node:path';
import type { VaultIndex } from './indexer';
import { boilerplate, cleanJournal, heatWeeks, isoDay, journalStats, plusDays, promptFor, withPrompt, writtenWords, type JournalSettings, type JournalStats } from '../shared/journal';

export interface JournalHost {
  root(): string | null;
  index: VaultIndex;
  /** The day note's path for a day (it may not exist yet). */
  dailyPath(day: Date): string;
  /** Opens (making it the first time) a day's note: its path. */
  openDaily(day: Date): Promise<string>;
  write(rel: string, text: string): Promise<void>;
  now?(): number;
}

export interface JournalView extends JournalStats {
  today: string;
  prompt: string;
  settings: JournalSettings;
  /** Each day's words over the heatmap's weeks. */
  words: Record<string, number>;
  weeks: (string | null)[][];
  todayPath: string;
}

const at = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
};

export class JournalService {
  private cached: JournalSettings | null = null;
  private cachedFor: string | null = null;
  constructor(private host: JournalHost) {}

  private file(): string | null {
    const r = this.host.root();
    return r ? path.join(r, '.neuralvault', 'journal.json') : null;
  }

  async settings(): Promise<JournalSettings> {
    const f = this.file();
    if (this.cached && this.cachedFor === f) return this.cached;
    let raw: unknown = null;
    if (f) {
      try {
        raw = JSON.parse(await fsp.readFile(f, 'utf8'));
      } catch {
        raw = null;
      }
    }
    this.cached = cleanJournal(raw);
    this.cachedFor = f;
    return this.cached;
  }

  async save(patch: Partial<JournalSettings>): Promise<JournalSettings> {
    const next = cleanJournal({ ...(await this.settings()), ...patch });
    const f = this.file();
    if (!f) throw new Error('Open your notes first.');
    await fsp.mkdir(path.dirname(f), { recursive: true });
    // Whole or not at all (3.1 review): a crash mid-write never leaves half a file that reads as no settings.
    const tmp = `${f}.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`;
    await fsp.writeFile(tmp, JSON.stringify(next, null, 2), 'utf8');
    await fsp.rename(tmp, f);
    this.cached = next;
    this.cachedFor = f;
    return next;
  }

  async view(skip = 0): Promise<JournalView> {
    const settings = await this.settings();
    const today = isoDay(new Date(this.host.now?.() ?? Date.now()));
    const weeks = heatWeeks(today);
    const words: Record<string, number> = {};
    const first = weeks[0].find(Boolean) ?? plusDays(today, -371);
    const found: [string, string][] = [];
    for (let iso = first; iso <= today; iso = plusDays(iso, 1)) {
      const c = this.host.index.content(this.host.dailyPath(at(iso)));
      if (c) found.push([iso, c]);
    }
    // A template's own words repeat in every day note: only what the person wrote counts.
    const boiler = boilerplate(found.map(([, c]) => c));
    for (const [iso, c] of found) {
      const n = writtenWords(c, boiler);
      if (n) words[iso] = n;
    }
    return { today, prompt: promptFor(today, settings.prompts, skip), settings, words, weeks, todayPath: this.host.dailyPath(at(today)), ...journalStats(words, today, settings.minWords) };
  }

  /** The day's prompt written into today's note (made the first time): the note and the line to write on. */
  async write(prompt?: string): Promise<{ path: string; line: number }> {
    const settings = await this.settings();
    const now = new Date(this.host.now?.() ?? Date.now());
    const words = (prompt ?? '').trim().slice(0, 200) || promptFor(isoDay(now), settings.prompts);
    const rel = await this.host.openDaily(now);
    const content = this.host.index.content(rel) ?? '';
    const { text, line } = withPrompt(content, words);
    if (text !== content) await this.host.write(rel, text);
    return { path: rel, line };
  }

  /** The Journal page: a note holding the journal block, made the first time. */
  async openPage(): Promise<string> {
    const rel = 'Journal.md';
    if (this.host.index.content(rel) === undefined) await this.host.write(rel, '# Journal\n\n```journal\n```\n');
    return rel;
  }

  /** A new day note's words with the day's prompt added, when that is switched on. */
  async intoNewDaily(content: string, day: Date): Promise<string> {
    try {
      const s = await this.settings();
      if (!s.addToDaily) return content;
      return withPrompt(content, promptFor(isoDay(day), s.prompts)).text;
    } catch {
      return content;
    }
  }
}

export function registerJournal(handle: (channel: string, fn: (...args: any[]) => unknown) => void, svc: () => JournalService): void {
  handle('journal:view', (skip: unknown) => svc().view(Number.isInteger(skip) ? (skip as number) : 0));
  handle('journal:save', (patch: unknown) => {
    const p = (patch && typeof patch === 'object' ? patch : {}) as Partial<JournalSettings>;
    return svc().save({ ...(Array.isArray(p.prompts) ? { prompts: p.prompts } : {}), ...(typeof p.addToDaily === 'boolean' ? { addToDaily: p.addToDaily } : {}), ...(typeof p.minWords === 'number' ? { minWords: p.minWords } : {}) });
  });
  handle('journal:open', () => svc().openPage());
  handle('journal:write', (prompt: unknown) => svc().write(typeof prompt === 'string' ? prompt : undefined));
}
