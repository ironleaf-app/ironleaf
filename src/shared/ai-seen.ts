// What the AI has read: every note and file whose words went to an assistant or another program, when, and for what. Kept
// on this PC beside Ironleaf's own files, never in the notes, and never the words themselves. Pure.

import { isDestination, type Destination } from './sensitivity';

/** One reading, as it happens. */
export interface SeenBy {
  /** Who read: "The side chat", or an app's own name. */
  name: string;
  rels: readonly string[];
  /** The whole of it, or only the lines a search found. */
  how: 'read' | 'part';
  /** What for, as the privacy trail says it: "for a meeting's minutes". */
  what?: string;
  to?: Destination;
}
export interface SeenFor {
  what: string;
  who: string;
  at: number;
  times: number;
  whole: boolean;
  to: Destination | null;
}
/** One note or file and everything it was read for, newest first. */
export interface SeenItem {
  first: number;
  times: number;
  by: SeenFor[];
}
export interface SeenLog {
  /** When this began to be written down. */
  since: number;
  items: Record<string, SeenItem>;
}
/** A line of the page. */
export interface SeenRow extends SeenItem {
  path: string;
  title: string;
  /** Kept from every AI, and whether that can be changed here: a file goes by the note it is kept with. */
  never: boolean;
  note: boolean;
  gone: boolean;
}

/** What each is kept to: the newest reasons a note was read for, and how many notes. */
const REASONS = 12;
const MOST = 20_000;
/** The same thing read again within this is one reading: an answer looks at a note several times over. */
const ONCE = 10 * 60_000;

/** What a reading was for, in words that stand alone: "a question in the chat", "a search for “tiles”". */
export function seenWords(what: string | undefined, how: SeenBy['how']): string {
  const w = (what ?? '').trim();
  if (!w) return how === 'read' ? 'an answer in the chat' : 'finding an answer';
  if (/^search for /.test(w)) return `a ${w}`;
  if (w === 'notes matching a question') return 'finding what answers a question';
  return w.replace(/^for /, '');
}

export function addSeen(log: SeenLog, s: SeenBy, now: number): SeenLog {
  const items = { ...log.items };
  const what = seenWords(s.what, s.how);
  for (const rel of new Set(s.rels)) {
    const was = items[rel];
    const same = was?.by.find((b) => b.what === what && b.who === s.name);
    const again = !!same && now - same.at < ONCE;
    const mine: SeenFor = { what, who: s.name, at: now, times: (same?.times ?? 0) + (again ? 0 : 1), whole: s.how === 'read' || !!same?.whole, to: s.to ?? same?.to ?? null };
    // Lines found by a search and then the whole of it, for one question, are one reading of it.
    const near = was?.by.some((b) => now - b.at < ONCE) ?? false;
    items[rel] = { first: was?.first ?? now, times: (was?.times ?? 0) + (near ? 0 : 1), by: [mine, ...(was?.by ?? []).filter((b) => b !== same)].slice(0, REASONS) };
  }
  const all = Object.entries(items);
  if (all.length <= MOST) return { ...log, items };
  return { ...log, items: Object.fromEntries(all.sort(([, a], [, b]) => b.by[0].at - a.by[0].at).slice(0, MOST)) };
}

/** A note or folder under another name takes what was written of it along. */
export function movedSeen(log: SeenLog, from: string, to: string): SeenLog {
  const items: Record<string, SeenItem> = {};
  for (const [p, i] of Object.entries(log.items)) items[p === from ? to : p.startsWith(`${from}/`) ? to + p.slice(from.length) : p] = i;
  return { ...log, items };
}

const time = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);
const count = (v: unknown): number => (typeof v === 'number' && v >= 1 && v < 1e9 ? Math.round(v) : 1);
/** Read back from this PC with care: a file can be half written, or changed by hand. */
export function cleanSeen(v: unknown, now: number): SeenLog {
  const o = (v && typeof v === 'object' ? v : {}) as { since?: unknown; items?: unknown };
  const items: Record<string, SeenItem> = {};
  for (const [path, raw] of Object.entries((o.items && typeof o.items === 'object' ? o.items : {}) as Record<string, unknown>)) {
    const i = (raw && typeof raw === 'object' ? raw : {}) as { first?: unknown; times?: unknown; by?: unknown };
    const by = (Array.isArray(i.by) ? i.by : []).flatMap((x): SeenFor[] => {
      const b = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
      const at = time(b.at);
      return at && typeof b.what === 'string' && typeof b.who === 'string' ? [{ what: b.what.slice(0, 200), who: b.who.slice(0, 80), at, times: count(b.times), whole: b.whole === true, to: isDestination(b.to) ? b.to : null }] : [];
    });
    if (path && by.length) items[path] = { first: time(i.first) ?? by[by.length - 1].at, times: count(i.times), by: by.sort((a, b) => b.at - a.at).slice(0, REASONS) };
  }
  return { since: time(o.since) ?? now, items };
}

/** Where the words went, for a person. */
export const wentTo = (to: Destination | null): string => (to === 'here' ? 'stayed on this PC' : to === 'outside app' ? 'to another app' : to === 'cloud' ? 'to your AI' : '');
