// The one answer that stands above what a search finds, or none: where a thing is, what was done the last time, or
// what else a thing is called. Never two: the first that the words plainly ask for.

import { whereIs, type Seen } from '../money/seen';
import type { All } from '../types';
import { askedOf, lastTime, type LastTime } from './last-time';
import { alsoAs, type AlsoAs } from './same';

export type Answered = { is: 'seen'; of: Seen[] } | { is: 'last'; of: LastTime } | { is: 'same'; of: AlsoAs };

export async function answerTo(all: All, typed: string): Promise<Answered | null> {
  if (askedOf(typed)) { const of = lastTime(all, typed); if (of) return { is: 'last', of }; }
  const seen = whereIs(all, typed);
  if (seen.length) return { is: 'seen', of: seen };
  const same = alsoAs(all, typed);
  return same && { is: 'same', of: same };
}
