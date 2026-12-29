// Subjects the notes keep coming back to that have no page of their own: a name, or two or three words said again and again
// in the same order. Each with the lines that speak of it, which are the first draft of its page. Pure; tests/find-more.test.mjs.

import { dateOf, daysApart, isoOf } from '../../hub';
import { STOP_WORDS } from '../../stop-words';
import { rootsOf } from '../../usual';
import { isDoing, noteName, thingsIn } from '../alike';
import { fullDay } from '../say';
import type { All, From } from '../types';
import { linesOf, undated } from './lines';

export interface GapLine extends From { words: string; group: 'about' | 'open' | 'days' | 'also' }
export interface Gap {
  key: string;
  /** As it is written most often. */
  name: string;
  notes: number;
  since: string;
  lines: GapLine[];
}
export const GAP_GROUPS: Readonly<Record<GapLine['group'], string>> = { about: 'What it is', days: 'Day by day', open: 'Still to do, where it stands', also: 'Also said' };
const NOTES = 6;
const WEEKS = 21;
/** The same line in every note is a form, not a subject. */
const WAYS = 5;
const NAME = /\p{Lu}[\p{L}\d’'-]*(?:\s+(?:(?:of|the|and|de|la|du)\s+)?\p{Lu}[\p{L}\d’'-]*){0,3}/gu;
const NOT_NAMES = /^(?:I|I['’]\p{L}+|Mr|Mrs|Ms|Dr|(?:Mon|Tues?|Wed(?:nes)?|Thu(?:rs?)?|Fri|Sat(?:ur)?|Sun)(?:day)?|Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?|Christmas|Easter|Today|Tomorrow|Yesterday|Australia|Australian|English|Yes|No|OK|AM|PM)$/u;
/** Words of any page at all. */
const PLAIN = new Set('note notes page list week weeks month months year years day days today tomorrow yesterday morning afternoon evening night weekend next last new old good bad big small long short more less much many lot bit way ways thing things time times work working works done open closed left right people person everyone everybody meeting meetings call calls email emails phone message project projects plan plans idea ideas question questions answer review update status draft final version part parts number numbers total cost costs price amount per each every one two three four five six seven eight nine ten first second third half quarter hour hours minute minutes dollars'.split(' '));

const VERB = /\b(?:see|sees|saw|says?|said|get|gets|got|go|goes|went|come|comes|came|makes?|made|takes?|took|uses?|wants?|needs?|asks?|told|tells?|look|looks|keeps?|kept|puts?|gives?|gave|goes|runs?|ran|feels?|felt|knows?|knew|thinks?|thought|likes?|starts?|ends?|works?|seems?|let|lets|held|holds?|left|leaves|stays?|sent|sends?|bring|brings|brought)\b/;
interface Said { key: string; said: string; line: number; /** The two words on either side: always the same ones, it is a piece of a sentence that was copied. */ by: [string, string] }
function saidIn(lines: readonly { line: number; words: string }[]): Said[] {
  const out: Said[] = [];
  const had = new Set<string>();
  const put = (said: string, line: number, by: () => [string, string]) => {
    const key = said.toLocaleLowerCase('en-AU').replace(/['’]s$/u, '').replace(/['’]/g, '’');
    if (key.length < 4 || had.has(`${line} ${key}`)) return;
    had.add(`${line} ${key}`);
    out.push({ key, said: said.replace(/['’]s$/u, ''), line, by: by() });
  };
  for (const { line, words } of lines) {
    for (const m of words.matchAll(NAME)) {
      const all = m[0].split(/\s+/);
      const begins = m.index === 0 || /[.!?:•“"(]\s*$/.test(words.slice(0, m.index));
      const runs = begins ? [all, all.slice(1)] : [all];
      for (const run of runs) {
        while (run.length && NOT_NAMES.test(run[0])) run.shift();
        while (run.length && (NOT_NAMES.test(run.at(-1)!) || /^(?:of|the|and|de|la|du)$/.test(run.at(-1)!))) run.pop();
        // A line's first word has its capital anyway.
        if (!run.length || (begins && run === runs[0] && run.length < 2)) continue;
        if (run.length === 1 && (run[0].length < 4 || !/\p{Ll}/u.test(run[0]))) continue;
        put(run.join(' '), line, () => [words.slice(0, m.index).trim().split(/\s+/).slice(-2).join(' '), words.slice(m.index + m[0].length).trim().split(/\s+/).slice(0, 2).join(' ')]);
      }
    }
    const tokens = words.replace(/\S*[\p{L}\d]\.[\p{L}\d]\S*/gu, ' . ').replace(/\[\[(?:[^\]|]+\|)?([^\]]+)\]\]/g, '$1').split(/([^\p{L}\d’' -]+)/u);
    for (const part of tokens) {
      const w = part.trim().split(/\s+/);
      if (/^\p{Lu}\p{Ll}+$/u.test(w[0])) w[0] = w[0].toLocaleLowerCase('en-AU');
      if (w.length < 2) continue;
      const good = w.map((x) => x.length > 2 && !STOP_WORDS.has(x) && !PLAIN.has(x) && /^\p{Ll}+$/u.test(x));
      for (let i = 0; i + 1 < w.length; i++) for (const len of [2, 3]) {
        if (!good[i] || !good[i + 1] || (len === 3 && !good[i + 2])) break;
        const said = w.slice(i, i + len).join(' ');
        if (thingsIn(said).length === len && !isDoing(said) && !VERB.test(said) && !/(?:ed|ly|ing)$/.test(said) && !/^\p{Ll}+(?:ed|ly)\b/u.test(said)) put(said, line, () => [w.slice(Math.max(0, i - 2), i).join(' '), w.slice(i + len, i + len + 2).join(' ')]);
      }
    }
  }
  return out;
}

/** With the same word before it or after it most times, or the same two round it, it is a piece of something longer. */
function isPiece(by: readonly [string, string][]): boolean {
  const most = (of: readonly string[]) => { const n = new Map<string, number>(); for (const w of of) if (w) n.set(w, (n.get(w) ?? 0) + 1); return Math.max(0, ...n.values()); };
  const said = (w = '') => (STOP_WORDS.has(w.toLowerCase()) ? '' : w.toLowerCase());
  return Math.max(most(by.map((x) => said(x[0].split(' ').at(-1)))), most(by.map((x) => said(x[1].split(' ')[0]))), most(by.map((x) => x.join(' | ').toLowerCase()).filter((x) => x.length > 6))) > by.length / 2;
}
/** Whether a word is written without its capital in two notes or more. */
function oftenSmall(all: All, word: string): boolean {
  const re = new RegExp(`(?<![\\p{L}\\d])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!\\p{L})`, 'u');
  let n = 0;
  for (const x of all.notes) if (x.text.includes(word) && re.test(x.text) && ++n > 1) return true;
  return false;
}
/** Of a long line, the sentences that speak of it. */
const about = (line: string, key: string): string => (line.length < 160 ? line : line.split(/(?<=[.!?;])\s+(?=\S)/).filter((s) => s.toLowerCase().replace(/['’]/g, '’').includes(key)).join(' ') || line);
const subjectsOf = (all: All, n: All['notes'][number]): Said[] => all.kept(n, () => saidIn(linesOf(all, n)), 'subjects');
/** Every note read for its subjects, a few at a time. */
export function* readSubjects(all: All): Iterable<void> {
  let n = 0;
  for (const x of all.notes) if (x.is !== 'person') { subjectsOf(all, x); if (++n % 40 === 0) yield; }
}
const cache = new WeakMap<All['notes'], Gap[]>();
export function gapsIn(all: All): Gap[] {
  const had = cache.get(all.notes);
  if (had) return had;
  const people = new Set([...all.known, all.me ?? ''].flatMap((p) => [p.toLowerCase(), ...p.toLowerCase().split(/\s+/)]).filter(Boolean));
  // What has a page already, by its name, another name for it or its folder; and what a page's longer name takes in.
  const pages = all.notes.filter((n) => n.is === 'note' || n.is === 'project' || n.is === 'person');
  const called = pages.flatMap((n) => {
    const a = n.props.aliases;
    return [noteName(n.title), ...n.path.split('/').slice(0, -1), ...(Array.isArray(a) ? a.map(String) : typeof a === 'string' ? a.split(',') : [])];
  }).map((t) => new Set(rootsOf(t)));
  const found = new Map<string, { said: Map<string, number>; at: Map<string, Said[]> }>();
  for (const n of all.notes) {
    if (n.is === 'person') continue;
    for (const s of subjectsOf(all, n)) {
      const f = found.get(s.key) ?? { said: new Map(), at: new Map() };
      found.set(s.key, f);
      f.said.set(s.said, (f.said.get(s.said) ?? 0) + 1);
      f.at.set(n.path, [...(f.at.get(n.path) ?? []), s]);
    }
  }
  const good: Gap[] = [];
  for (const [key, f] of found) {
    if (f.at.size < NOTES) continue;
    const words = key.split(/\s+/);
    if (isPiece([...f.at.values()].map((x) => x[0].by))) continue;
    if (words.every((w) => people.has(w)) || people.has(key)) continue;
    // A word that is as often written small is a word with a capital, not a name.
    if (words.length === 1 && oftenSmall(all, key)) continue;
    const roots = rootsOf(key);
    if (!roots.length || called.some((c) => roots.every((r) => c.has(r)))) continue;
    const of = [...f.at].map(([p]) => all.note(p)!).filter(Boolean);
    const lines: GapLine[] = [];
    const seen = new Set<string>();
    for (const n of of) for (const at of new Set(f.at.get(n.path)!.map((s) => s.line))) {
      const l = linesOf(all, n).find((x) => x.line === at);
      const words = l ? about(l.on ? undated(l.words) : l.words, key) : '';
      const same = words.toLowerCase().replace(/[\d\W]+/g, ' ').trim();
      if (!l || !same || seen.has(same) || words.length > 400) continue;
      seen.add(same);
      const group = l.open ? 'open' : new RegExp(`^(?:the |our |a )?${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/’/g, '[’\']')}(?:['’]s)?\\s+(?:is|are|was|were|has|have|means|will|can|stands|sits|opens|costs|needs|wants)\\b`, 'iu').test(words) ? 'about' : l.on ? 'days' : 'also';
      lines.push({ path: n.path, line: l.line, title: n.title, words, ...(l.on && { day: l.on }), group });
    }
    if (lines.length < WAYS) continue;
    const days = of.map((n) => n.day).sort();
    if (daysApart(days[0], days.at(-1)!) < WEEKS) continue;
    const order = Object.keys(GAP_GROUPS);
    lines.sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group) || (a.day ?? '9').localeCompare(b.day ?? '9') || a.path.localeCompare(b.path) || a.line! - b.line!);
    const [name] = [...f.said].toSorted((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
    good.push({ key, name: name.replace(/^\p{Ll}/u, (c) => c.toLocaleUpperCase('en-AU')), notes: of.length, since: days[0], lines });
  }
  good.sort((a, b) => b.notes - a.notes || b.key.length - a.key.length || a.key.localeCompare(b.key));
  // "North wall" and "wall beds" out of "north wall beds" are one subject: the longer, unless the shorter is said far more.
  const out: Gap[] = [];
  for (const g of good) {
    const r = rootsOf(g.key);
    const at = out.findIndex((o) => { const x = rootsOf(o.key); return r.every((y) => x.includes(y)) || x.every((y) => r.includes(y)); });
    if (at < 0) out.push(g);
    else if (g.key.length > out[at].key.length && g.notes >= out[at].notes * 0.8) out[at] = g;
  }
  cache.set(all.notes, out);
  return out;
}

/** The page it would make: their own lines, each with the note it is from. */
export function pageOf(g: Gap, lines: readonly GapLine[], today: string): string {
  const parts = (Object.keys(GAP_GROUPS) as GapLine['group'][]).flatMap((group) => {
    const of = lines.filter((l) => l.group === group);
    return of.length ? [`## ${GAP_GROUPS[group]}\n\n${of.map((l) => `- ${l.words.replace(/[.\s]+$/, '')} ([[${l.title}]]${l.day && group !== 'open' ? `, ${fullDay(l.day, today)}` : ''})`).join('\n')}`] : [];
  });
  return `# ${g.name}\n\n${parts.join('\n\n')}\n`;
}

/** One a week: the same one all week, and none in a week whose one was said no to or made. */
export function weeksGap(all: All, gaps: readonly Gap[], left: (key: string) => boolean): Gap | null {
  const now = dateOf(all.today);
  const monday = isoOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7)).getTime());
  const by = (key: string) => { let h = 5381; for (const c of `${monday}${key}`) h = (Math.imul(h, 33) + c.charCodeAt(0)) >>> 0; return h; };
  const g = gaps.slice(0, 5).toSorted((a, b) => by(b.key) - by(a.key))[0];
  return g && !left(g.key) ? g : null;
}
