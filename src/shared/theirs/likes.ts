// SPDX-License-Identifier: AGPL-3.0-or-later
// How somebody likes things, as the notes say it: the lines under "How they like it" on their page, and lines about them
// that say what they like, can't stand or always ask. Their own words from the notes, never a guess about them. Pure.

import { namedIn } from '../named';
import { plainLine } from '../line-said';
import type { Whose } from './away';

/** Where such lines are kept on somebody's page. */
export const LIKES = 'How they like it';
const HEAD = /^#{1,6}\s+(?:\*\*)?(?:how (?:they|she|he|\p{Lu}\p{L}+) likes? (?:it|things)(?: done)?|(?:likes(?: and dislikes)?|prefers|preferences|how to (?:write|talk|work with|reach) (?:to )?(?:them|her|him|\p{Lu}\p{L}+)|good to know))(?:\*\*)?:?\s*#*\s*$/iu;

export interface Like {
  /** As written, without its bullet. */
  words: string;
  line: number;
  /** It stands under that heading, so somebody put it there. */
  kept?: true;
}
/** Under the heading: each line of it. */
export function keptLikes(text: string): Like[] {
  const out: Like[] = [];
  let on = 0;
  text.split(/\r?\n/).forEach((l, line) => {
    const head = /^(#{1,6})\s/.exec(l);
    if (head) return void (on = HEAD.test(l) ? head[1].length : on && head[1].length > on ? on : 0);
    const words = plainLine(l);
    if (on && words && !/^\s*(?:```|---)/.test(l)) out.push({ words, line, kept: true });
  });
  return out;
}

// A whole word: "gloves" is not "loves".
const SAYS = new RegExp(`(?<![\\p{L}\\p{N}’'-])(?:${[
  "(?:really |much |always |usually |generally |only )?(?:likes?|loves?|prefers?|hates?|dislikes?|insists? on|appreciates?)\\b(?! (?:(?:you|me|us|him|her|them|the (?:idea|new|look)|this|that)\\b|it\\s*(?:[.!,;]|$)))",
  "(?:doesn[’']t|does not|don[’']t|do not) (?:really )?(?:like|want|care for|read|answer|pick up|do)\\b",
  "(?:can[’']t|cannot) (?:stand|bear|abide|read)\\b",
  '(?:always|never|only|usually) (?:asks?|wants?|reads?|answers?|replies|rings?|calls?|picks? up|checks?|needs?|says no)\\b',
  '(?:wants?|needs?) (?:the |all |all the )?(?:it|things|everything|(?:total|price|bill|short version|bottom line)|numbers|prices|figures|bad news) (?:\\w+ ){0,3}(?:first|in writing|by email|on one page|short|early|straight|up front|upfront)\\b',
  '(?:is |are )?(?:best|easiest|happiest) (?:by|with|on|before|after|in|reached|rung|called)\\b',
  '(?:never|not|no calls?|only|best|don[’\']t (?:ring|call|write|email|text)(?: (?:her|him|them))?) (?:before|after) \\d',
  '(?:is )?allergic to\\b',
].join('|')})`, 'iu');
/** What reads like it and is about one thing, one day, or not known. */
const ONCE = /\b(?:today|tomorrow|yesterday|tonight|this (?:week|time|morning|afternoon)|last (?:week|time|night)|would|might|maybe|perhaps|if|asked|wanted|said|seems?|think|not sure|looks like|sounds like|feels like|(?:mon|tues|wednes|thurs|fri|satur|sun)day)\b|\?\s*$|[“"‘]/iu;

/** A line that says how somebody likes things, and who; null for anything that could be something else. */
export function likesIn(raw: string, w: Pick<Whose, 'page' | 'known' | 'me'>): { who: string; words: string } | null {
  if (raw.length > 260 || /^\s*(?:#|\||```|>)/.test(raw) || /\[[ xX/-]\]/.test(raw)) return null;
  const words = plainLine(raw);
  if (/\d{4}-\d{2}-\d{2}/.test(words)) return null;
  const parts = words.split(/(?<=[.!?;])\s+/);
  for (const part of parts) {
    const m = SAYS.exec(part);
    if (!m || ONCE.test(part)) continue;
    // "Coffee with Tom: he always wants the numbers in writing": what is after the colon is what he likes.
    const colon = /^([^:]*):\s*(?=(?:s?he|they)\b)/i.exec(part.slice(0, m.index));
    const before = part.slice(0, m.index);
    const named = namedIn(before, w.known, w.me);
    // The one who likes it comes straight before: "Mia prefers", "Mia, who runs the cafe, hates". On their own page nobody
    // need be named.
    const who = named.length === 1 && before.split(/\s+/).length <= 9 && (!before.includes(':') || !!colon || [named[0], named[0].split(/\s+/)[0]].includes(before.trim().replace(/:$/, ''))) && !/\b(?:and|or|but|for|to|with|from|about)\s*$/i.test(before) ? named[0]
      : !named.length && w.page && /^(?:(?:she|he|they|also|and)\s*)*$/i.test(before.trim()) ? w.page
      : null;
    if (who) return { who, words: (colon ? part.slice(colon[0].length) : part).replace(/;$/, '').trim().replace(/^\p{Ll}/u, (c) => c.toLocaleUpperCase('en-AU')) };
  }
  return null;
}

/** Whether two lines say the same of somebody. Their name in both is not something said. */
export const sameLike = (a: string, b: string, who: string): boolean => {
  const name = new Set(who.toLowerCase().split(/\s+/));
  const calm = (s: string) => new Set((s.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []).filter((w) => !name.has(w)));
  const [x, y] = [calm(a), calm(b)];
  const shared = [...x].filter((w) => y.has(w)).length;
  return shared >= 0.7 * Math.min(x.size, y.size) && shared > 1;
};

/** A line as it goes under the heading: "Mia prefers the total first" on Mia's page is "Prefers the total first". */
export function asLike(words: string, who: string): string {
  const first = who.split(/\s+/)[0];
  const bare = words.replace(new RegExp(`^(?:${[who, first].map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')}|she|he|they)(?:,[^,]{1,60},|:)?\\s+(?=(?:${SAYS.source}))`, 'iu'), '');
  return `- ${bare.replace(/^\p{Ll}/u, (c) => c.toLocaleUpperCase('en-AU')).replace(/[.\s]+$/, '')}`;
}

/** A person's page with a line put under that heading, made at the end of the front when there is none. */
export function putLike(text: string, line: string): string {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  const at = lines.findIndex((l) => HEAD.test(l));
  if (at < 0) return `${text.trimEnd()}${text.trim() ? eol + eol : ''}## ${LIKES}${eol}${eol}${line}${eol}`;
  const level = /^#+/.exec(lines[at])![0].length;
  let end = lines.findIndex((l, i) => i > at && (/^#+/.exec(l)?.[0].length ?? 9) <= level);
  if (end < 0) end = lines.length;
  while (end > at + 1 && !lines[end - 1].trim()) end--;
  lines.splice(end, 0, ...(end === at + 1 ? [''] : []), line);
  return lines.join(eol);
}
