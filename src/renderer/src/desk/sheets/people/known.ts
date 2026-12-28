// Everybody in the notes with what the pages draw of them worked out: what is owed either way, how often you meet, why
// somebody counts as gone quiet, and what their note is tagged.

import { readClockTime } from '../../../../../shared/clock';
import { asOfNow, longWords, type Owing, owing, type Rhythm, rhythmOf } from '../../../../../shared/contact-beat';
import { cadenceOf, cadenceWords } from '../../../../../shared/keep-in-touch';
import { isProtected, type PersonAction, type PersonCard } from '../../../../../shared/people';
import type { NoteMeta } from '../../../../../shared/types';
import { areaOfPath } from '../../../state/areas';
import type { Glance } from '../../glance';

export interface Known {
  c: PersonCard;
  rhythm: Rhythm;
  /** What you owe them, and what they owe you. */
  owe: Owing;
  owed: Owing;
  /** Why they count as gone quiet, in words; empty when they don't. */
  quiet: string;
  /** How often you said you wanted to be in touch, when it has been longer than that. */
  wanted: string;
  tags: readonly string[];
  /** Kept from the assistant unless it is allowed. */
  shut: boolean;
}

/** Tags that say what kind of note it is, which every one of them is. */
const KIND = /^(person|people|contact|org|orgs|organi[sz]ations?|company|companies)$/i;
const soonest = (a: PersonAction, b: PersonAction) => (a.date ?? '9999').localeCompare(b.date ?? '9999');

const minuteNow = () => ((d) => d.getHours() * 60 + d.getMinutes())(new Date());

/** `due`: they are to be kept in touch with, and it has been longer than that. */
export function knownOf(card: PersonCard, today: string, notes: ReadonlyMap<string, NoteMeta>, due?: boolean): Known {
  const note = card.path ? notes.get(card.path) : undefined;
  const start = (path: string | undefined) => ((t) => (t ? t.hours * 60 + t.minutes : undefined))(readClockTime(path && notes.get(path)?.props.time));
  const c = { ...asOfNow(card, today, minuteNow(), (m) => start(m.path)), youOweItems: card.youOweItems.toSorted(soonest), owesYouItems: card.owesYouItems.toSorted(soonest) };
  const rhythm = rhythmOf(c, today);
  const every = due && cadenceOf(note?.props);
  const wanted = every ? cadenceWords(every) : '';
  const long = rhythm.since === null ? 'Nothing noted yet of being in touch' : `Quiet for ${longWords(rhythm.since)}`;
  return {
    c,
    rhythm,
    owe: owing(c.youOweItems, today),
    owed: owing(c.owesYouItems, today),
    wanted,
    quiet: wanted ? `${long}; you wanted to be in touch ${wanted}.` : c.quiet ? `${long}${c.quiet.usualDays ? `, usually every ${longWords(c.quiet.usualDays)}` : ''}.` : '',
    tags: (note?.tags ?? []).filter((t) => !KIND.test(t)),
    shut: isProtected(note?.props, areaOfPath(c.path ?? c.namedIn ?? '')?.id),
  };
}

/** "today", "yesterday", "6 days ago". */
export const agoWords = (days: number): string => (days < 1 ? 'today' : days === 1 ? 'yesterday' : `${longWords(days)} ago`);
/** "today", "tomorrow", "in 6 days". */
export const aheadWords = (days: number): string => (days < 1 ? 'today' : days === 1 ? 'tomorrow' : `in ${longWords(days)}`);
export const things = (n: number): string => `${n} ${n === 1 ? 'thing' : 'things'}`;

// Somebody with no note of their own is looked at where they were first named; which of the names there is meant goes with
// it as its line.
const named: string[] = [];
export function lookFor(c: Pick<PersonCard, 'id' | 'path' | 'namedIn'>): Glance | null {
  if (c.path) return { path: c.path };
  if (!c.namedIn) return null;
  const had = named.indexOf(c.id);
  return { path: c.namedIn, line: had < 0 ? named.push(c.id) - 1 : had };
}
export const lookedFor = (path: string, line: number | undefined): string => (line === undefined ? path : named[line]);
