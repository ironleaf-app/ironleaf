// What came back, read as words and nothing else. The file is somebody else's until shown otherwise: it is never run or
// drawn. One part is taken out of it by its exact marks, and only what that part should hold, in the shape and size it
// should be, comes out of here.

import { GAP } from './send-pieces';
import { cleanName, oneLine, seen } from './send-safe';

export const MOST_FILE = 30 * 1024 * 1024;
const MOST_PART = 1024 * 1024;
const MOST_THINGS = 5000;
const OPEN = '<script type="application/json" id="ironleaf-sent">';
const SHUT = '</script>';

export interface Answers {
  /** What was sent, by the name it was given on this PC. */
  id: string;
  /** Who it was made for, when it was made for one person. */
  to: string;
  name: string;
  /** When they saved it, by their clock. */
  at: string;
  gaps: Record<string, string | string[]>;
  ticks: Record<string, boolean>;
  /** Lines whose words they changed, whole, a gap as one letter of its own. */
  words: Record<string, string>;
  remarks: Record<string, string>;
}

/** What the file says it asked. Trusted only for words to show when this PC doesn't know what was sent. */
export interface AskedThere {
  title: string;
  ask: { id: string; label: string }[];
  ticks: { id: string; label: string; on: boolean }[];
}

export type Read = { ok: true; answers: Answers; there: AskedThere } | { ok: false; why: 'not-ours' | 'empty' | 'newer' | 'broken' | 'big' };

const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v.slice(0, MOST_THINGS) : []);

/** Only the names that a sent file can hold, each value as `read` makes it. */
function pick<T>(from: unknown, name: RegExp, read: (v: unknown) => T | undefined): Record<string, T> {
  const out: Record<string, T> = {};
  let n = 0;
  for (const [k, v] of Object.entries(rec(from))) {
    if (!name.test(k)) continue;
    const got = read(v);
    if (got === undefined) continue;
    out[k] = got;
    if (++n >= MOST_THINGS) break;
  }
  return out;
}

const words = (most: number) => (v: unknown): string | undefined => {
  if (typeof v !== 'string') return undefined;
  const said = seen(v.slice(0, most)).trim();
  return said || undefined;
};
const GAP_ID = /^g\d{1,5}$/;
const TICK_ID = /^t\d{1,6}(?:c\d{1,2})?$/;
const LINE_ID = /^l\d{1,6}(?:c\d{1,2})?$/;

export function readAnswers(file: string): Read {
  if (file.length > MOST_FILE) return { ok: false, why: 'big' };
  const at = file.indexOf(OPEN);
  if (at < 0) return { ok: false, why: 'not-ours' };
  if (file.indexOf(OPEN, at + 1) >= 0) return { ok: false, why: 'broken' };
  const from = at + OPEN.length;
  const to = file.indexOf(SHUT, from);
  if (to < 0) return { ok: false, why: 'broken' };
  if (to - from > MOST_PART) return { ok: false, why: 'big' };
  let whole: Record<string, unknown>;
  try {
    whole = rec(JSON.parse(file.slice(from, to)));
  } catch {
    return { ok: false, why: 'broken' };
  }
  if (whole.ironleaf !== 'sent') return { ok: false, why: 'broken' };
  if (typeof whole.v !== 'number' || whole.v < 1) return { ok: false, why: 'broken' };
  if (whole.v > 1) return { ok: false, why: 'newer' };
  if (typeof whole.id !== 'string' || !/^[a-z0-9]{20,40}$/.test(whole.id)) return { ok: false, why: 'broken' };
  if (!whole.answers) return { ok: false, why: 'empty' };
  const a = rec(whole.answers);
  const when = typeof a.at === 'string' ? Date.parse(a.at.slice(0, 40)) : NaN;
  const answers: Answers = {
    id: whole.id,
    to: oneLine(typeof whole.to === 'string' ? whole.to : '', 60),
    name: cleanName(a.name),
    at: Number.isNaN(when) ? '' : new Date(when).toISOString(),
    gaps: pick(a.gaps, GAP_ID, (v) => (Array.isArray(v) ? (v.length ? v.slice(0, 20).map((x) => oneLine(typeof x === 'string' ? x : '', 80)).filter(Boolean) : undefined) : words(10_000)(v))),
    ticks: pick(a.ticks, TICK_ID, (v) => (typeof v === 'boolean' ? v : undefined)),
    // The letter that stands for a gap is one of the unseen ones: kept here, where it means something.
    words: pick(a.words, LINE_ID, (v) => (typeof v === 'string' ? v.slice(0, 20_000).split(GAP).map(seen).join(GAP) : undefined)),
    remarks: pick(a.remarks, LINE_ID, words(4000)),
  };
  const label = (v: unknown): string => oneLine(typeof v === 'string' ? v : '', 120);
  const there: AskedThere = {
    title: label(whole.title) || 'Untitled',
    ask: list(whole.ask).map(rec).filter((x) => typeof x.id === 'string' && GAP_ID.test(x.id)).map((x) => ({ id: String(x.id), label: label(x.label) || 'Answer' })),
    ticks: list(whole.ticks).map(rec).filter((x) => typeof x.id === 'string' && TICK_ID.test(x.id)).map((x) => ({ id: String(x.id), label: label(x.label) || 'Tick', on: x.on === true })),
  };
  return { ok: true, answers, there };
}

/** Why a file couldn't be taken, in words. */
export const WHY: Record<Exclude<Read, { ok: true }>['why'], string> = {
  'not-ours': 'That file isn’t one that was sent from Ironleaf.',
  empty: 'Nothing has been filled in there yet. It’s the file as it was sent: ask for the one they saved.',
  newer: 'That came from a newer Ironleaf than this one. Update Ironleaf, then open it again.',
  broken: 'That file has been changed or cut short on its way, so its answers can’t be read. Ask them to send it again.',
  big: 'That file is too big to be answers from Ironleaf.',
};
