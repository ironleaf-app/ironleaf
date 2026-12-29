// SPDX-License-Identifier: AGPL-3.0-or-later
// The meeting that needn't happen: each thing on its agenda held against what was settled since the one before it, a decision,
// a job done or a question answered. Only when every one of them is settled is anything said. Pure;
// tests/noticed-meetings.test.mjs.

import { kindOf } from '../answers';
import type { Decided } from '../decided';
import { firstName, type Letter } from '../letters';
import { namedIn } from '../named';
import { saidDates } from '../said-dates';
import { rootsOf } from '../usual';

/** A line that settles something: what it says, where, and since when. */
export interface Settling {
  words: string;
  is: 'decided' | 'done' | 'answered';
  path: string;
  line?: number;
  title: string;
  day: string;
  with: readonly string[];
  /** The question it answers, whose words count as its own. */
  asked?: string;
}
export interface Settled {
  item: string;
  by: Settling;
}
export const decidedAs = (d: Decided): Settling => ({ words: d.words, is: 'decided', path: d.path, line: d.line, title: d.title, day: d.day, with: d.with });

/** Every meeting has these, and none is held for them. */
const MANNERS = /^(?:(?:any )?other business|a\.?o\.?b\.?|welcome|apologies|introductions?|who (?:is|’s|'s) here|minutes(?: of (?:the )?last.*)?|last (?:time|meeting)(?:’s minutes)?|next (?:meeting|date|time)|close|wrap[- ]?up|thanks|tea|lunch|break)[.:]?$/i;
/** Talk that no line in a note stands in for. */
const TALK = /\b(?:catch[- ]?up|update|updates|progress|news|how (?:is|are|’s|'s|did|was|were)\b.*\b(?:go|going|gone|went|feel\w*|getting on|travelling)|round the (?:table|room)|go(?:ing)? round|brainstorm|ideas?|walk ?(?:through|round)|demo|show|look at|safety|feedback|thoughts?|concerns?|worries|discuss(?:ion)? of|training|practice|interview|meet)\b/i;
const FILLS = new Set(rootsOf('discuss talk decide decision agree agreed settle choose pick sort confirm review question whether should what which who when where how much many need needs left still about over get'));
/** A job of finding out isn't the finding. */
const ENQUIRE = /^(?:ask|find out|check|ring|call|email|phone|chase|look into|look at|see (?:if|whether|what|who)|talk to|speak to|discuss|think|decide|work out|get a (?:price|quote)|get (?:prices|quotes)|text|message|remind)\b/i;
const MONEY = /[$£€]\s?\d|\b\d[\d,.]*\s?(?:dollars?|each|per)\b/i;

const aboutOf = (words: string): string[] => rootsOf(words).filter((r) => !FILLS.has(r));

/** Whether a line settles an item of the agenda. */
export function settles(item: string, by: Settling, people: readonly string[], rare: (root: string) => boolean): boolean {
  const about = aboutOf(item);
  if (!about.length) return false;
  const has = new Set([...rootsOf(by.words), ...rootsOf(by.asked ?? '')]);
  const both = about.filter((r) => has.has(r));
  // Of three or fewer words, all of them; of more, all but one.
  if (both.length < (about.length <= 3 ? about.length : about.length - 1) || !both.some(rare)) return false;
  // A line about far more than the item is about something else as well as it.
  if (about.length === 1 && has.size > 5) return false;
  const kind = kindOf(item);
  if (by.is === 'done') {
    if (['who', 'when', 'much', 'where', 'why', 'which'].includes(kind)) return false;
    return !ENQUIRE.test(by.words) || ENQUIRE.exec(by.words)![0].toLowerCase() === ENQUIRE.exec(item)?.[0].toLowerCase();
  }
  if (kind === 'who') return namedIn(by.words, people, null).length > 0;
  if (kind === 'when') return saidDates(by.words, { from: by.day, to: by.day }).length > 0 || /\b(?:mon|tues|wednes|thurs|fri|satur|sun)days?\b|\b\d{1,2}(?::\d{2})?\s?(?:am|pm)\b/i.test(by.words);
  if (kind === 'much') return /\bmany\b/i.test(item) ? /\d/.test(by.words) : MONEY.test(by.words);
  return true;
}

/** What settled each thing on an agenda, the last word on each; null while one of them is still open, or there are fewer than two. */
export function allSettled(items: readonly string[], settling: readonly Settling[], asked: readonly { what: string; day: string }[], people: readonly string[], rare: (root: string) => boolean): Settled[] | null {
  const real = items.filter((i) => !MANNERS.test(i.trim()));
  if (real.length < 2) return null;
  const last = settling.toSorted((a, b) => b.day.localeCompare(a.day) || a.path.localeCompare(b.path) || (a.line ?? 0) - (b.line ?? 0));
  const out: Settled[] = [];
  for (const item of real) {
    if (TALK.test(item)) return null;
    const by = last.find((s) => settles(item, s, people, rare));
    if (!by) return null;
    // Asked again since, it is open again.
    const about = aboutOf(item);
    if (asked.some((q) => q.day >= by.day && about.every((r) => rootsOf(q.what).includes(r)))) return null;
    out.push({ item, by });
  }
  return out;
}

/** The note that goes out in its place. `on`: the day as it is said, "on Friday 8 January". */
export function insteadLetter({ name, on, people, settled }: { name: string; on: string; people: readonly string[]; settled: readonly Settled[] }): Letter {
  const lines = settled.map(({ item, by }) => {
    const words = `${by.words.replace(/[.\s]+$/, '')}.`;
    // What was decided often names the thing itself: it isn't said twice.
    const named = by.is !== 'done' && aboutOf(item).every((r) => rootsOf(by.words).includes(r));
    return `- ${named ? words : `${item.trim().replace(/[.?:\s]+$/, '')}: ${by.is === 'done' ? 'done.' : words}`}`;
  });
  return {
    who: people.length > 1 ? 'everyone coming' : people[0] ?? 'everyone coming',
    all: [...people],
    subject: `No need to meet ${on}: ${name}`,
    words: `Hi ${people.length === 1 ? firstName(people[0]) : 'everyone'},\n\nEverything we were going to talk about ${on} is settled, so I don’t think we need to meet:\n\n${lines.join('\n')}\n\nIf there is something else you want to talk about, say so and we’ll keep the time.`,
  };
}
