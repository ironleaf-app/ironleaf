// Where else a day that moved is written: the lines that say the same thing on the old day, and what comes after it and
// would now start too soon. What a line is about is told by its own words, the notes it links to and the project it is in.
// A record of a day gone (a meeting that was held) says what was said then, so it is shown and left alone. Pure.

import { addDays, dateOf, daysApart } from '../hub';
import type { Moved } from './moved';
import { plainWords } from './moved';
import { daysSaid, sayLike } from './written';

export interface CarryNote {
  path: string;
  title: string;
  text: string;
  /** The day it is a record of: a daily note, a meeting. */
  day?: string | null;
  /** In the same project as what moved. */
  near?: boolean;
  /** Links to the note what moved is in, or is linked from it. */
  linked?: boolean;
}

/** 'sum': worked out from a figure that changed. */
export type CarryWhy = 'same' | 'after' | 'sum' | 'maybe' | 'record';

export interface CarryPlace {
  id: string;
  path: string;
  title: string;
  line: number;
  /** The whole line as it stands, so it is changed only if it still says this. */
  text: string;
  from: number;
  to: number;
  said: string;
  says: string;
  /** The day it would then be; '' for a figure. */
  day: string;
  why: CarryWhy;
  task: boolean;
}

export interface Carry {
  moved: Moved;
  places: CarryPlace[];
}

const COMMON = new Set(
  'the and for with from into onto our your their his her its that this these those are was were will would shall should must have has had not but all any one two new get got make made send sent ask tell then than when what which who whom how out off over under again about before after until due day date week month year today tomorrow mon tue wed thu fri sat sun monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october november december jan feb mar apr jun jul aug sep sept oct nov dec draft final note notes meeting project plan task tasks finish finished start started done complete completed deadline moved'.split(' '),
);
const stem = (w: string): string => (w.length > 4 ? w.replace(/(?:ies|ing|ed|es|s|e|y)$/, '') : w);

/** The words that say what something is about. */
export function about(words: string): Set<string> {
  const out = new Set<string>();
  for (const w of words.toLowerCase().match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) ?? []) {
    const bare = w.replace(/['’]s?$/, '');
    // "Fit-out" is one word, and "Harbour-side" is two.
    const parts = bare.split('-');
    const one = parts.length > 1 && parts.some((p) => p.length < 4 || COMMON.has(p)) ? [parts.join('')] : parts;
    for (const p of one) if (p.length > 2 && !COMMON.has(p) && !/^\d+$/.test(p)) out.add(stem(p));
  }
  return out;
}

/** How much of `of` is said in `by`, from 0 to 1. */
function shared(of: ReadonlySet<string>, by: ReadonlySet<string>): { part: number; n: number } {
  let n = 0;
  for (const w of of) if (by.has(w)) n++;
  return { part: of.size ? n / of.size : 0, n };
}

const TASK = /^\s*(?:>\s*)*(?:[-*+]|\d{1,9}[.)])\s+\[(.)\]\s/;
const HEAD = /^(#{1,6})\s+(.*)$/;
const FENCE = /^\s*(?:```|~~~)/;
/** Said of the end of something, so a line in the project itself that says it is about the project's own day. */
const ENDS = /\b(?:due|deadline|finish(?:es|ed)?|done|ends?|end date|complete[ds]?|completion|opens?|opening|launch(?:es)?|go(?:es)? live|live|hand(?:s|ed)?\s?over|handover|deliver(?:ed|s|y)?|ready|target)\b/i;
const TOUCHED = /^\s*(?:updated|modified|created|checked|reviewed|date|day|last\b[^:]*|added)\s*:/i;
const WAITS = /⛔️?\s*([\w-]+(?:\s*,\s*[\w-]+)*)/u;
const OWN_ID = /🆔️?\s*([\w-]+)/u;
const DUE = /📅️?\s*(\d{4}-\d{2}-\d{2})/u;

/** A quick no for a note that can't say the day in any way: most of them. */
function mightSay(iso: string): RegExp {
  const d = dateOf(iso);
  const m = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'][d.getMonth()];
  const n = d.getDate();
  return new RegExp(`${iso}|(?<!\\d)0?${n}(?:st|nd|rd|th)?(?:\\s+of)?\\s+${m}|${m}[a-z]*\\.?\\s+0?${n}(?!\\d)|(?<!\\d)0?${n}/0?${d.getMonth() + 1}(?!\\d)`, 'i');
}

/** Off a weekend, unless it was on one. */
const workday = (iso: string, like: string): string => {
  const off = (x: string) => [0, 6].includes(dateOf(x).getDay());
  let d = iso;
  while (off(d) && !off(like)) d = addDays(d, 1);
  return d;
};

export function carryOf(moved: Moved, notes: readonly CarryNote[], today: string): Carry {
  const might = mightSay(moved.from);
  const thing = about(moved.words);
  const own = notes.find((n) => n.path === moved.path);
  // A line of two words or fewer ("Pour the slab") leans on the note it is in to say which.
  const base = (moved.path.split('/').pop() ?? '').replace(/\.md$/i, '');
  const wider = about(`${own?.title ?? base}`);
  const link = new RegExp(`\\[\\[(?:[^\\]|#]*/)?${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:[#|][^\\]]*)?\\]\\]`, 'i');
  // One word that is the whole of what it is, said of its end in both: "Fit-out finished", "the fit-out is finished".
  const named = thing.size === 1 && [...thing][0].length > 4 && ENDS.test(moved.words);
  const places: CarryPlace[] = [];
  const put = (n: CarryNote, line: number, text: string, d: { from: number; to: number; words: string }, day: string, why: CarryWhy) =>
    places.push({ id: `${n.path}\n${line}\n${d.from}`, path: n.path, title: n.title, line, text, from: d.from, to: d.to, said: d.words, says: sayLike(d.words, day, today), day, why, task: TASK.test(text) });

  for (const n of notes) {
    if (!might.test(n.text)) continue;
    const lines = n.text.split(/\r?\n/);
    const titled = about(n.title);
    let under = new Set<string>();
    let code = false;
    lines.forEach((text, i) => {
      if (FENCE.test(text)) code = !code;
      const h = HEAD.exec(text);
      if (h) under = about(h[2]);
      if (code || !might.test(text) || TOUCHED.test(text) || (n.path === moved.path && text === moved.line)) return;
      const box = TASK.exec(text)?.[1];
      if (box && /[xX-]/.test(box)) return;
      if (/🔁/u.test(text)) return;
      const old = !box && !!n.day && n.day < today;
      const hits = daysSaid(text, old ? n.day! : today).filter((d) => d.iso === moved.from);
      if (!hits.length) return;
      const says = about(plainWords(text, today));
      const line = shared(thing, says);
      const round = shared(thing, new Set([...says, ...under, ...titled]));
      const linked = link.test(text);
      // Away from the project, "the timber floor is laid" is another floor: every word of it has to be there.
      const here = n.near || n.linked || n.path === moved.path || linked;
      const same =
        // It says the thing itself.
        (line.n >= 2 && line.part >= (here ? 0.6 : 1)) || (thing.size === 1 && line.n === 1 && (here || shared(wider, says).n > 0 || (named && ENDS.test(text)))) ||
        // It says enough of it for where it is.
        (here && line.n >= 1 && round.part >= 0.6) ||
        // It is about the project, or in it and about its end.
        (moved.kind === 'project' && ((linked && ENDS.test(text)) || (n.path === moved.path && ENDS.test(text)) || (line.n >= 1 && line.part >= 0.5 && ENDS.test(text))));
      const maybe = !same && (n.path === moved.path || n.near || linked || (line.n >= 2 && line.part >= 0.5));
      if (!same && !maybe) return;
      for (const d of hits) put(n, i, text, d, moved.to, old ? 'record' : same ? 'same' : 'maybe');
    });
  }

  // What waits on it moves along with it, and what waits on that; each keeps its own distance, off the weekend.
  const by = daysApart(moved.from, moved.to);
  const id = moved.line && OWN_ID.exec(moved.line)?.[1];
  if (id && by > 0) {
    const waits: { n: CarryNote; line: number; text: string; on: string[]; id?: string; due: string }[] = [];
    for (const n of notes) {
      if (!n.text.includes('⛔')) continue;
      n.text.split(/\r?\n/).forEach((text, line) => {
        const on = WAITS.exec(text)?.[1].split(/\s*,\s*/);
        const due = DUE.exec(text)?.[1];
        if (on && due && /[^xX-]/.test(TASK.exec(text)?.[1] ?? 'x')) waits.push({ n, line, text, on, id: OWN_ID.exec(text)?.[1], due });
      });
    }
    const met = new Set<string>([id]);
    const queue: { id: string; to: string }[] = [{ id, to: moved.to }];
    for (let q = queue.shift(); q; q = queue.shift()) {
      for (const w of waits) {
        const key = `${w.n.path}\n${w.line}`;
        // One with days to spare after it does not have to move.
        if (!w.on.includes(q.id) || met.has(key) || w.due > q.to) continue;
        met.add(key);
        const day = workday(addDays(w.due, by), w.due);
        const d = daysSaid(w.text, today).find((x) => x.iso === w.due && w.text.slice(0, x.from).trimEnd().match(/📅️?$/u));
        if (!d) continue;
        // On the old day itself, it was first taken for something else.
        const had = places.findIndex((p) => p.path === w.n.path && p.line === w.line);
        if (had >= 0 && places[had].why === 'same') continue;
        if (had >= 0) places.splice(had, 1);
        put(w.n, w.line, w.text, d, day, 'after');
        if (w.id && !met.has(w.id)) (met.add(w.id), queue.push({ id: w.id, to: day }));
      }
    }
  }
  const order: CarryWhy[] = ['same', 'after', 'sum', 'maybe', 'record'];
  places.sort((a, b) => order.indexOf(a.why) - order.indexOf(b.why) || (a.why === 'after' ? a.day.localeCompare(b.day) : 0) || (a.path === moved.path ? -1 : b.path === moved.path ? 1 : a.title.localeCompare(b.title)) || a.line - b.line);
  return { moved, places };
}

/** The places that are ticked to begin with. */
export const isSure = (p: Pick<CarryPlace, 'why'>): boolean => p.why === 'same' || p.why === 'after' || p.why === 'sum';

export interface CarryChange {
  path: string;
  line: number;
  text: string;
  next: string;
}

/** The lines as they would be, one change a line however many days it says. */
export function changesOf(places: readonly CarryPlace[]): CarryChange[] {
  const lines = new Map<string, CarryPlace[]>();
  for (const p of places) lines.set(`${p.path}\n${p.line}`, [...(lines.get(`${p.path}\n${p.line}`) ?? []), p]);
  return [...lines.values()].map((of) => {
    let next = of[0].text;
    for (const p of [...of].sort((a, b) => b.from - a.from)) next = next.slice(0, p.from) + p.says + next.slice(p.to);
    return { path: of[0].path, line: of[0].line, text: of[0].text, next };
  });
}

/** A note's text with some of its lines changed, each only where it still says what it said; and how many were not found.
 *  One line may become several, and several one again. */
export function putChanges(text: string, changes: readonly CarryChange[]): { text: string; did: CarryChange[] } {
  const lines = text.split('\n');
  const did: CarryChange[] = [];
  for (const c of changes) {
    const was = c.text.split('\n');
    const is = (i: number) => was.every((w, k) => lines[i + k]?.replace(/\r$/, '') === w);
    // Lines may have been written above it since.
    let at = is(c.line) ? c.line : -1;
    for (let k = 1; at < 0 && k < lines.length; k++) at = is(c.line - k) ? c.line - k : is(c.line + k) ? c.line + k : -1;
    if (at < 0) continue;
    const end = lines[at].endsWith('\r') ? '\r' : '';
    lines.splice(at, was.length, ...c.next.split('\n').map((l) => l + end));
    did.push({ ...c, line: at });
  }
  return { text: lines.join('\n'), did };
}
