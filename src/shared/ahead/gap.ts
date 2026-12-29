// SPDX-License-Identifier: AGPL-3.0-or-later
// The ten-minute gap: the one thing that truly fits between now and going in. It fits only when there is reason to think so:
// a length written on it, how long things like it have taken, or the kind of thing that is a few minutes for anybody. What
// is said to somebody who will be in the room waits for the room. Pure; tests/gap.test.mjs.

import { addDays, daysApart } from '../hub';
import { sortOf, type Learned } from './takes';

export interface Small {
  key: string;
  words: string;
  due: string | null;
  /** Not before this day. */
  start?: string | null;
  length?: number | null;
  spent?: number | null;
  project?: string | null;
  /** Whom it is for, by name, and everybody it names. */
  to?: string | null;
  names?: readonly string[];
  after?: boolean;
}
export interface Fit {
  key: string;
  min: number;
  how: { is: 'said' } | { is: 'learned'; n: number } | { is: 'usual' };
  why: { is: 'there'; who: string } | { is: 'meeting' } | { is: 'late'; days: number } | { is: 'today' } | { is: 'begun' } | { is: 'soon'; due: string } | { is: 'any' };
}
/** Between these many minutes away, a meeting leaves a gap: less is time to walk in, more is time to work. */
export const GAP = { least: 4, most: 20 } as const;
/** Kept to get there. */
const WALK = 2;

const FEW = /^(?:text|message|reply|confirm|thank|rsvp|forward|pay|renew|cancel|print|remind|nudge|let|rename|file|save|download|e-?mail|mail|send|post|answer)\b/i;
const CALL = /^(?:ring|call|phone|book|order|chase)\b/i;
const BIG = /\b(?:and then|then|all (?:the|of)|every|each|report|proposal|presentation|review of|plan for|draft|write up|write-up)\b/i;
/** Said to somebody, so it is said to their face when they are about to be in the room. */
const SAID = /^(?:ask|tell|talk|speak|check with|go over|go through|discuss|raise|agree|ring|call|phone|show)\b/i;
const plain = (words: string): string => words.replace(/^[^\p{L}]+/u, '').replace(/^(?:please|then|also|need to|to|i(?:'|’)ll|remember to)\s+/i, '');

/** How long one takes, when that is known or as good as; null: nobody could say. */
export function trulyTakes(t: Pick<Small, 'words' | 'length' | 'spent'>, learned: Learned): Pick<Fit, 'min' | 'how'> | null {
  const had = Math.max(0, t.spent ?? 0);
  if (t.length) return { min: Math.max(3, Math.round(t.length * (learned.runs?.by ?? 1)) - had), how: { is: 'said' } };
  const words = plain(t.words);
  const few = FEW.test(words) ? 5 : CALL.test(words) ? 10 : null;
  // One that is more than one thing is nobody's few minutes.
  if (few !== null && (BIG.test(words) || words.split(/\s+/).length > 16)) return null;
  const like = learned.sorts[sortOf(t.words)];
  // Time spent on one with no length says it is longer than was thought.
  if (like && few !== null && !had) return { min: Math.max(3, Math.round(like.min)), how: { is: 'learned', n: like.n } };
  return few !== null && !had ? { min: few, how: { is: 'usual' } } : null;
}

const RANK = { there: 0, meeting: 1, late: 2, today: 3, begun: 4, soon: 5, any: 6 } as const;
/** Everything that fits, the best first. `people` will be there; `project` is the meeting's. */
export function inTheGap(of: readonly Small[], { until, today, learned, people = [], project = null, not = new Set() }: { until: number; today: string; learned: Learned; people?: readonly string[]; project?: string | null; not?: ReadonlySet<string> }): Fit[] {
  if (until < GAP.least || until > GAP.most) return [];
  const there = new Set(people.map((p) => p.toLowerCase()));
  return of.flatMap((t): (Fit & { due: string })[] => {
    if (not.has(t.key) || t.after || (t.start && t.start > today)) return [];
    const who = t.to && there.has(t.to.toLowerCase()) ? t.to : null;
    if (SAID.test(plain(t.words)) && [t.to ?? '', ...(t.names ?? [])].some((n) => there.has(n.toLowerCase()))) return [];
    const takes = trulyTakes(t, learned);
    if (!takes || takes.min > until - WALK) return [];
    const why: Fit['why'] = who ? { is: 'there', who }
      : project && t.project === project ? { is: 'meeting' }
      : t.due && t.due < today ? { is: 'late', days: daysApart(t.due, today) }
      : t.due === today ? { is: 'today' }
      : t.spent ? { is: 'begun' }
      : t.due && t.due <= addDays(today, 7) ? { is: 'soon', due: t.due }
      : { is: 'any' };
    return [{ key: t.key, ...takes, why, due: t.due ?? '9' }];
  }).sort((a, b) => RANK[a.why.is] - RANK[b.why.is] || Number(a.how.is === 'usual') - Number(b.how.is === 'usual') || a.due.localeCompare(b.due) || a.min - b.min || a.key.localeCompare(b.key))
    .map(({ due: _due, ...f }) => f);
}
