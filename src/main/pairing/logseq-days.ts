// The days in a Logseq folder. A journal page's file is named for its day ("2026_12_30.md"), but a link to it is written
// the way the folder's settings show a day ("[[Dec 30th, 2026]]" unless somebody chose another way). Both are read here,
// from the two lines of logseq/config.edn that say how, so a link to a day lands on that day's note.

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const DAYS = 'mon|tue|wed|thu|fri|sat|sun|monday|tuesday|wednesday|thursday|friday|saturday|sunday';

/** What each letter group of a written format stands for. */
const PARTS: [RegExp, string][] = [
  [/^yyyy/, '(?<y>\\d{4})'],
  [/^yy/, '(?<yy>\\d{2})'],
  [/^MMMM|^MMM/, `(?<name>${MONTHS.map((m) => `${m}|${m.slice(0, 3)}`).join('|')})`],
  [/^MM|^M/, '(?<m>\\d{1,2})'],
  [/^do/, '(?<d>\\d{1,2})(?:st|nd|rd|th)'],
  [/^dd|^d/, '(?<d>\\d{1,2})'],
  [/^E{1,4}/, `(?:${DAYS})`],
];

/** A day read from words written in `format`, as YYYY-MM-DD, or null when they aren't one. */
function reader(format: string): (words: string) => string | null {
  let rest = format;
  let re = '';
  const used = new Set<string>();
  while (rest) {
    const part = PARTS.find(([p]) => p.test(rest));
    if (part) {
      const name = /\?<(\w+)>/.exec(part[1])?.[1];
      // A format that says the same thing twice is read by its first.
      re += name && used.has(name) ? part[1].replace(/\?<\w+>/, '?:') : part[1];
      if (name) used.add(name);
      rest = rest.slice(part[0].exec(rest)![0].length);
    } else {
      re += rest[0] === "'" ? '' : rest[0].replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&');
      rest = rest.slice(1);
    }
  }
  const whole = new RegExp(`^${re}$`, 'i');
  return (words) => {
    const g = whole.exec(words.trim())?.groups;
    if (!g) return null;
    const y = g.y ? Number(g.y) : g.yy ? 2000 + Number(g.yy) : NaN;
    const m = g.name ? MONTHS.findIndex((x) => x.startsWith(g.name.toLowerCase().slice(0, 3))) + 1 : Number(g.m);
    const d = Number(g.d);
    const real = new Date(y, m - 1, d);
    if (!(real.getFullYear() === y && real.getMonth() === m - 1 && real.getDate() === d)) return null;
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  };
}

export interface LogseqDays {
  /** A page name that is a day ("Dec 30th, 2026"), as YYYY-MM-DD. */
  named(name: string): string | null;
  /** A journal file's name without its ending ("2026_12_30"), as YYYY-MM-DD. */
  filed(stem: string): string | null;
}

/** A setting's words in config.edn, with its comments (";; …") left out. */
export function configWords(config: string, key: string): string | null {
  const live = config.split(/\r?\n/).map((l) => l.replace(/^\s*;.*$/, '').replace(/^((?:[^";]|"(?:[^"\\]|\\.)*")*);.*$/, '$1')).join('\n');
  return new RegExp(`:${key}\\s+"((?:[^"\\\\]|\\\\.)*)"`).exec(live)?.[1] ?? null;
}

export function logseqDays(config: string): LogseqDays {
  const shown = configWords(config, 'journal/page-title-format');
  const file = configWords(config, 'journal/file-name-format');
  const first = (formats: (string | null)[]) => {
    const readers = [...new Set(formats.filter((f): f is string => !!f))].map(reader);
    return (words: string) => {
      for (const r of readers) {
        const day = r(words);
        if (day) return day;
      }
      return null;
    };
  };
  return {
    named: first([shown, 'MMM do, yyyy', 'yyyy-MM-dd']),
    filed: first([file, 'yyyy_MM_dd', 'yyyy-MM-dd', 'yyyyMMdd', shown, 'MMM do, yyyy']),
  };
}
