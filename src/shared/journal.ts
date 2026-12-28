// The journal (3.1 wave B, #20): a prompt a day for the day note, a writing streak and a year of days as a heatmap.
// Local only: the prompts live in the vault (.neuralvault/journal.json, main/journal.ts), the days are the day notes
// already there, and nothing leaves the PC. Pure; tests in tests/journal-31.test.mjs.

export const DEFAULT_PROMPTS = [
  'What went well today?',
  'What is on your mind right now?',
  'What did you learn today?',
  'Who made your day better, and how?',
  'What would make tomorrow a good day?',
  'What are you putting off, and why?',
  'What are you grateful for today?',
  'What surprised you today?',
  'What is one small win from today?',
  'What drained you today, and what gave you energy?',
  'What would you tell yourself a year ago?',
  'What do you want to remember about today?',
];

export interface JournalSettings {
  prompts: string[];
  /** Write the day's prompt into each new day note. */
  addToDaily: boolean;
  /** How many words make a day count as written. */
  minWords: number;
}

export const DEFAULT_JOURNAL: JournalSettings = { prompts: DEFAULT_PROMPTS, addToDaily: false, minWords: 10 };

/** Settings as read from the file (anything odd falls back to the defaults). */
export function cleanJournal(raw: unknown): JournalSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const prompts = Array.isArray(r.prompts) ? r.prompts.map((p) => String(p ?? '').replace(/\s+/g, ' ').trim().slice(0, 200)).filter(Boolean).slice(0, 120) : [];
  const min = Number(r.minWords);
  return { prompts: prompts.length ? prompts : DEFAULT_PROMPTS, addToDaily: r.addToDaily === true, minWords: Number.isFinite(min) && min >= 1 && min <= 500 ? Math.round(min) : DEFAULT_JOURNAL.minWords };
}

const pad = (n: number) => String(n).padStart(2, '0');
export const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const at = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
};
export const plusDays = (iso: string, n: number) => {
  const d = at(iso);
  return isoDay(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12));
};

/** The day's prompt: they rotate one a day, the same all day. */
export function promptFor(iso: string, prompts: readonly string[], skip = 0): string {
  if (!prompts.length) return '';
  const d = at(iso);
  // Calendar days since 1 January, counted in UTC so a clock change never repeats or skips a prompt.
  const n = Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 1)) / 86_400_000) + d.getFullYear() * 366 + skip;
  return prompts[((n % prompts.length) + prompts.length) % prompts.length];
}

/** The words a person wrote in a day note: not its properties, headings, empty boxes or a template's bare labels. */
export function writtenWords(content: string, boiler?: ReadonlySet<string>): number {
  let text = content;
  if (text.startsWith('---')) {
    const end = text.indexOf('\n---', 3);
    if (end > 0) text = text.slice(end + 4);
  }
  let n = 0;
  for (const raw of text.split(/\r?\n/)) {
    const l = raw.trim();
    if (boiler?.has(l)) continue;
    if (!l || /^#{1,6}\s/.test(l) || /^[-*+]\s*(\[ \])?\s*$/.test(l) || /^[\w ]{1,30}::?\s*$/.test(l) || /^```/.test(l) || /^[-*_]{3,}$/.test(l)) continue;
    const words = l.replace(/^[-*+]\s+(\[.\]\s+)?/, '').replace(/\[\[([^\]|]+\|)?([^\]]+)\]\]/g, '$2').match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu);
    n += words?.length ?? 0;
  }
  return n;
}

export interface JournalStats {
  /** Days written in a row, up to today (or yesterday, while today is still open). */
  streak: number;
  longest: number;
  /** Days written in the last year, and their words. */
  days: number;
  totalWords: number;
  todayWritten: boolean;
}

/** The streak and totals from each day's words (YYYY-MM-DD → words), against today. */
export function journalStats(words: Record<string, number>, today: string, minWords: number): JournalStats {
  const wrote = (iso: string) => (words[iso] ?? 0) >= minWords;
  const todayWritten = wrote(today);
  let streak = 0;
  let d = todayWritten ? today : plusDays(today, -1);
  while (wrote(d) && streak < 4000) {
    streak++;
    d = plusDays(d, -1);
  }
  let longest = 0;
  let run = 0;
  let days = 0;
  let total = 0;
  for (let i = 371; i >= 0; i--) {
    const iso = plusDays(today, -i);
    if (wrote(iso)) {
      run++;
      days++;
      total += words[iso] ?? 0;
      longest = Math.max(longest, run);
    } else run = 0;
  }
  return { streak, longest: Math.max(longest, streak), days, totalWords: total, todayWritten };
}

/** A day's shade on the heatmap, 0 (nothing) to 4 (the most), by where its words sit among the year's. */
export function heatLevel(n: number, minWords: number, top: number): 0 | 1 | 2 | 3 | 4 {
  if (!n) return 0;
  if (n < minWords) return 1;
  const f = top > minWords ? (n - minWords) / (top - minWords) : 1;
  return f > 0.66 ? 4 : f > 0.33 ? 3 : 2;
}

/** The heatmap's weeks: columns of seven days (Monday first) ending with this week, the year before them. */
export function heatWeeks(today: string, weeks = 53): (string | null)[][] {
  const t = at(today);
  const monday = plusDays(today, -((t.getDay() + 6) % 7));
  const start = plusDays(monday, -7 * (weeks - 1));
  const out: (string | null)[][] = [];
  for (let w = 0; w < weeks; w++) {
    const col: (string | null)[] = [];
    for (let d = 0; d < 7; d++) {
      const iso = plusDays(start, w * 7 + d);
      col.push(iso > today ? null : iso);
    }
    out.push(col);
  }
  return out;
}

/** The prompt written into a day note: a heading with room under it (once). */
export function withPrompt(content: string, prompt: string): { text: string; line: number } {
  const lines = content.split(/\r?\n/);
  const head = `## ${prompt}`;
  const have = lines.findIndex((l) => l.trim() === head);
  if (have >= 0) return { text: content, line: have + 1 };
  const base = content.replace(/\s+$/, '');
  const text = `${base}${base ? '\n\n' : ''}${head}\n\n`;
  return { text, line: text.split('\n').length - 1 };
}

/** Lines that repeat in many day notes (a template's set words): not the person's writing. */
export function boilerplate(contents: readonly string[]): Set<string> {
  const seen = new Map<string, number>();
  for (const c of contents) for (const l of new Set(c.split(/\r?\n/).map((x) => x.trim()).filter((x) => x.length > 3))) seen.set(l, (seen.get(l) ?? 0) + 1);
  const min = Math.max(3, Math.ceil(contents.length * 0.25));
  return new Set([...seen.entries()].filter(([, n]) => n >= min).map(([l]) => l));
}
