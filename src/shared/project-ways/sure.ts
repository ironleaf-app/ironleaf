// How sure a date is: the steps it is about, run through many times by whoever has each and how late or early their things
// usually are (shared/decides), and whether the day has been put off already. Said only of a date somebody's record speaks
// for; the rest are left as they were, with nothing said. Pure.

import { decides, timesIn, type Decided, type Step, type Went } from '../decides';
import { daysApart } from '../hub';
import { longWords } from '../noticed/finders/took';
import { quote, shortDay } from '../noticed/say';
import { rootsOf } from '../usual';

export type Sure = 'sure' | 'likely' | 'doubtful';
export interface HowSure { sure: Sure; why: string }
export interface DateAsked {
  id: string;
  words: string;
  day: string;
  /** The day it was for when the plan was first agreed, when that was sooner. */
  first?: string;
}

/** The part of the runs that come in on time, in one of three words. */
export const sureness = (onTime: number): Sure => (onTime >= 0.8 ? 'sure' : onTime >= 0.4 ? 'likely' : 'doubtful');
const LESS: Record<Sure, Sure> = { sure: 'likely', likely: 'doubtful', doubtful: 'doubtful' };

/** The steps a date is about, by the words few of the others have, with all they wait on. */
function stepsFor(date: string, steps: readonly Step[], words: ReadonlyMap<string, string>): Step[] {
  const roots = new Map(steps.map((s) => [s.key, new Set(rootsOf(words.get(s.key) ?? ''))]));
  const most = Math.max(3, steps.length / 4);
  const about = rootsOf(date).filter((r) => { const n = steps.filter((s) => roots.get(s.key)!.has(r)).length; return n > 0 && n <= most; });
  const by = new Map(steps.map((s) => [s.key, s]));
  const in_ = new Set<string>();
  const take = (key: string) => { const s = by.get(key); if (!s || in_.has(key)) return; in_.add(key); for (const k of s.after ?? []) take(k); };
  for (const s of steps) if (about.some((r) => roots.get(s.key)!.has(r))) take(s.key);
  return steps.filter((s) => in_.has(s.key));
}

/** What it hangs on, in a sentence. Null when whoever has it has no record to go by. */
function why(is: Decided, steps: readonly Step[], words: ReadonlyMap<string, string>, today: string, sure: Sure): string | null {
  // The one the date waits for most often, of those somebody's record speaks for.
  const of = is.chain.toSorted((a, b) => b.often - a.often || b.to.localeCompare(a.to)).map((c) => steps.find((s) => s.key === c.key)!);
  const late = of.find((s) => s.due && s.due < today);
  if (late && sure !== 'sure') return `${quote(words.get(late.key)!, 60)} comes before it and is ${longWords(daysApart(late.due!, today))} late already.`;
  const by = of.find((s) => is.usual.has(s.who.trim().toLowerCase()));
  if (!by) return null;
  const u = is.usual.get(by.who.trim().toLowerCase())!;
  const name = (key: string) => quote(words.get(key)!, 60);
  // Nobody is usually late, and still it doesn't fit: it is the room that is short, not the people.
  if (sure !== 'sure' && u.late <= 0) {
    const at = is.chain.findIndex((c) => c.held);
    if (at > 0) return `${name(is.chain[at].key)} can’t be begun until ${name(is.chain[at - 1].key)} is done, and there is little room for both before it.`;
    const full = of.find((s) => s.lands && s.due && s.lands > s.due);
    return full ? `Your own days have no room for ${name(full.key)} until ${shortDay(full.lands!, today)}.` : null;
  }
  const whose = by.who ? `${by.who}’s things are` : 'Your things are';
  return `${name(by.key)} comes before it${by.due ? `, for ${shortDay(by.due, today)}` : ''}. ${whose} usually ${u.late > 0 ? `${longWords(u.late)} late` : u.late < 0 ? `${longWords(-u.late)} early` : 'done on their day'}${sure === 'sure' && u.late > 0 ? ', and there is room for that' : ''}.`;
}

export function sureOf(date: DateAsked, all: readonly Step[], words: ReadonlyMap<string, string>, went: readonly Went[], today: string): HowSure | null {
  if (date.day < today) return null;
  const moved = date.first && date.first < date.day ? `It was for ${shortDay(date.first, today)} at first.` : '';
  // A step down for after the date isn't what the date waits for, whatever words they share.
  const steps = stepsFor(date.words, all.filter((s) => !s.due || s.due <= date.day), words);
  const is = steps.length ? decides(steps, went, today, date.day) : null;
  if (!is || is.onTime === null || is.none.length > is.counted) return null;
  const plain = sureness(is.onTime);
  const says = why(is, steps, words, today, plain);
  if (!says) return null;
  return { sure: moved ? LESS[plain] : plain, why: [says, moved].filter(Boolean).join(' ') };
}
/** The last day of all, by the same runs its page already goes by. */
export function sureEnd(is: Decided): HowSure | null {
  if (is.onTime === null || !is.usual.size) return null;
  return { sure: sureness(is.onTime), why: `It ends in time ${timesIn(is.onTime)}.` };
}
