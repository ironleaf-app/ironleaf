// How tries are kept on this PC (Ironleaf's own folder, never the notes): read back with care, since a file can be
// half written, from a newer version, or changed by hand. Anything that isn't what it should be is left out. Pure.

import { isIsoDay } from './hub';
import type { Days, Trial, TrialChange } from './trial';

export const MOST_TRIES = 12;
const MOST_CHANGES = 600;
const record = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const words = (v: unknown, most: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, most) : '');
const day = (v: unknown) => (isIsoDay(v) ? v : null);
const amount = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e12 ? v : null);
const minutes = (v: unknown) => ((n) => (n !== null && n > 0 && n <= 1440 ? Math.round(n) : null))(amount(v));
const days = (v: unknown): Days => ({ start: day(record(v).start), day: day(record(v).day) });

function cleanChange(v: unknown): TrialChange | null {
  const c = record(v);
  const [key, what] = [words(c.key, 400), words(c.what, 400)];
  if (!key || !what) return null;
  switch (c.kind) {
    case 'move': return { kind: 'move', key, what, was: days(c.was), to: days(c.to) };
    case 'who': return { kind: 'who', key, what, was: words(c.was, 200), to: words(c.to, 200) };
    case 'hours': return { kind: 'hours', key, what, was: minutes(c.was), to: minutes(c.to) };
    case 'drop': return { kind: 'drop', key, what };
    case 'add': return { kind: 'add', key, what, is: c.is === 'date' ? 'date' : 'task', who: words(c.who, 200), start: day(c.start), day: day(c.day), minutes: minutes(c.minutes) };
    case 'money': return ((to) => (to === null ? null : { kind: 'money' as const, key, what, part: c.part === 'plan' ? ('plan' as const) : ('spent' as const), was: amount(c.was), to }))(amount(c.to));
    default: return null;
  }
}

export function cleanTries(v: unknown): Trial[] {
  const seen = new Set<string>();
  return (Array.isArray(v) ? v : []).slice(0, MOST_TRIES).flatMap((x): Trial[] => {
    const t = record(x);
    const id = words(t.id, 40);
    if (!/^[\w-]+$/.test(id) || seen.has(id)) return [];
    seen.add(id);
    const changes = (Array.isArray(t.changes) ? t.changes : []).slice(0, MOST_CHANGES).map(cleanChange).filter((c): c is TrialChange => !!c);
    return [{ id, name: words(t.name, 80), made: words(t.made, 30), changes }];
  });
}

/** Every project's tries by its path. */
export function cleanAllTries(v: unknown): Record<string, Trial[]> {
  const out: Record<string, Trial[]> = Object.create(null) as Record<string, Trial[]>;
  for (const [path, tries] of Object.entries(record(record(v).projects))) {
    const kept = cleanTries(tries);
    if (kept.length && path.length < 1000) out[path] = kept;
  }
  return out;
}
