// The gaps in a note somebody else is asked to fill in: `[ your phone number ]`, `[ tea / coffee ]`, a line of
// underscores, an empty cell of a table. A mark reads as plain words in any other app; this says what kind of answer it
// wants. Pure: the page that is sent, the note it is laid back on and the editor all read a gap from here.

export type GapKind = 'words' | 'lines' | 'number' | 'day' | 'yes' | 'one' | 'any';

export interface GapMark {
  kind: GapKind;
  /** What it asks for, when the mark says so itself. */
  label: string;
  choices: string[];
}

/** At most this many choices are offered; a longer list is only words. */
const MOST_CHOICES = 20;
const MARK = /(?<![\\!\[\p{L}\p{N}])\[ ([^[\]\n]{2,300}?) \](?![([:])/gu;
const YES = /^(?:yes|y)$/i;
const NO = /^(?:no|n)$/i;

/** What is inside the brackets, read: what kind of answer, and what to choose from. */
export function readMark(inner: string): GapMark | null {
  let said = inner.trim();
  if (!/\p{L}/u.test(said)) return null;
  const kind = /^(number|day|any|one)\s*:\s*/i.exec(said);
  const word = kind?.[1].toLowerCase();
  if (kind) said = said.slice(kind[0].length).trim();
  if (word === 'number' || word === 'day') return { kind: word, label: said, choices: [] };
  const choices = said.split(/\s+\/\s+/).map((c) => c.trim()).filter(Boolean);
  if (choices.length > 1 && choices.length <= MOST_CHOICES && choices.every((c) => c.length <= 80)) {
    if (word === 'any') return { kind: 'any', label: '', choices };
    return { kind: choices.length === 2 && YES.test(choices[0]) && NO.test(choices[1]) ? 'yes' : 'one', label: '', choices };
  }
  if (!said) return null;
  const long = /\s*(?:…|\.\.\.)$/.exec(said);
  return long && long.index ? { kind: 'lines', label: said.slice(0, long.index), choices: [] } : { kind: 'words', label: said, choices: [] };
}

/** A gap written out, as FORMAT.md has it. */
export function writeMark(m: GapMark): string {
  const label = m.label.replace(/[[\]\n]/g, ' ').trim();
  const choices = m.choices.map((c) => c.replace(/[[\]\n/]/g, ' ').trim()).filter(Boolean).join(' / ');
  switch (m.kind) {
    case 'number': return `[ number: ${label || 'how many'} ]`;
    case 'day': return `[ day: ${label || 'which day'} ]`;
    case 'lines': return `[ ${label || 'anything else'}… ]`;
    case 'yes': return '[ yes / no ]';
    case 'one': return `[ ${choices} ]`;
    case 'any': return `[ any: ${choices} ]`;
    default: return `[ ${label || 'your answer'} ]`;
  }
}

export interface FoundMark extends GapMark {
  from: number;
  to: number;
}

/** Every mark in a line of writing, in order. */
export function marksIn(line: string): FoundMark[] {
  if (!line.includes('[ ')) return [];
  const out: FoundMark[] = [];
  for (const m of line.matchAll(MARK)) {
    const read = readMark(m[1]);
    if (read) out.push({ ...read, from: m.index, to: m.index + m[0].length });
  }
  return out;
}

const BLANK = /(?<![\p{L}\p{N}_*\\])_{3,}(?![\p{L}\p{N}_*])/gu;

/** Runs of underscores left to be written on. Three of them alone are a line across the page, so those are none. */
export function blanksIn(line: string): { from: number; to: number }[] {
  if (!line.includes('___') || /^\s*_{3}\s*$/.test(line)) return [];
  return [...line.matchAll(BLANK)].map((m) => ({ from: m.index, to: m.index + m[0].length }));
}

/** An answer as the note will say it: a day in words, several choices with commas. */
export function answerWords(kind: GapKind, value: string | readonly string[]): string {
  if (typeof value !== 'string') return value.join(', ');
  return kind === 'day' ? dayInWords(value) : value;
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-12-17" as "Thu 17 Dec 2026"; anything else stays the words it is. */
export function dayInWords(iso: string, year = true): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return iso;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (Number.isNaN(d.getTime()) || d.getUTCDate() !== Number(m[3])) return iso;
  return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}${year ? ` ${m[1]}` : ''}`;
}
