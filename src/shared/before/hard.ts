// SPDX-License-Identifier: AGPL-3.0-or-later
// Say the hard part first: the line a reader most needs (something asked of them, a no, a price, a day that has moved),
// when it stands well down the page. Found by how such things are said; where that isn't plain, nothing is said. Moving it
// changes no word but the "So" it may open with. Pure; tests/before-it-goes.test.mjs.

import { daysSaid } from '../carry';
import { isOver, mayLean } from '../day-words';
import { rootsOf, sameJob } from '../usual';
import { spoken, type Page, type Said } from './read';

export type HardIs = 'ask' | 'no' | 'late' | 'price';
export interface Hard {
  is: HardIs | 'need';
  /** The line, and the one before it when it can't be read alone. */
  says: Said[];
  /** It can be put first as it is. */
  stands: boolean;
  /** It can be taken from where it is: nothing hangs under it, and it isn't all there is under its heading. */
  moves: boolean;
}
/** Words read before a thing counts as buried. */
export const BURIED = 60;

const VERB_OF_ASK = /\b(?:could|can|would|will) (?:you|one of you)\b(?! (?:believe|imagine|say|guess|see from|tell from))/i;
const PLEASE = /\bplease (?!find\b|see\b|note\b|be (?:aware|assured|advised)|do(?:n['’]t| not) (?:hesitate|worry)|feel free|accept|excuse|ignore|disregard|forgive|bear with|enjoy)\p{L}{2,}/iu;
const NEEDED = /\b(?:we|I)(?:['’]d| would)?(?: (?:still|now|also|just|really|will|do))? (?:need|want|require|like) (?:you to|(?:\p{L}+ )?(?:answer|decision|yes|approval|sign-?off|signature|deposit|go-?ahead) from you|your\b|an? (?:answer|decision|yes|sign-?off|signature|deposit|go-?ahead)\b|the (?:signed|final)\b)/iu;
const YOURS = /\b(?:you(?:['’]ll| will)? (?:need|have) to|you must|(?:waiting (?:on|for)|until we have|subject to) your|are you (?:able|happy|free|okay|ok|willing) (?:to|with|for)|do you (?:want|agree|approve|prefer|need)|would you (?:like|prefer|rather)|which (?:one |of \p{L}+ )?(?:do|would) you)\b/iu;
const TELL = /\blet (?:me|us) know (?:which|whether|by|what|when|who|how|if (?:you (?:agree|want|approve|would|are (?:happy|able|coming))|(?:that|this)(?:['’]s| is) (?:not|a problem)))\b|\btell (?:me|us) (?:which|whether|by|what|when|who|how)\b/i;
const NICE = /\b(?:any (?:questions|other questions|queries|problems)|anything else|hesitate|get in touch|hope (?:you|this|that|all)|look(?:ing)? forward|have a (?:good|great|nice|lovely)|thank you for|thanks for|if (?:you|there) (?:need|have|are|is) any|say hello|save the date)\b/i;
const ASKS = [VERB_OF_ASK, PLEASE, NEEDED, YOURS, TELL];

const NO = /\b(?:we|I)(?: (?:just|simply|really|now))? (?:can(?:['’]t|not)|won['’]t|will not|are (?:not able|unable)|am (?:not able|unable)|(?:have|had|will have) to (?:cancel|say no|decline|stop|pull out|withdraw|turn (?:it|this|that|you) down|call it off))\b|\b(?:we['’]re|I['’]m) (?:not able|unable|not going) to\b|\b(?:we['’]ve|we have|I['’]ve|I have) decided (?:not to|against)\b|\b(?:not going ahead|(?:is|has been|are|have been) (?:cancelled|called off|turned down|refused)|no longer (?:be able|possible|available|going)|(?:is|was)(?:n['’]t| not) (?:possible|approved))\b/i;
const NOT_A_NO = /\b(?:can(?:['’]t|not) (?:wait|thank|recommend|believe|remember|complain|fault|imagine|stop|help but|go wrong|say enough)|won['’]t (?:be long|take long|bother|keep you|go into)|(?:can(?:['’]t|not)|won['’]t) (?:\p{L}+ )?(?:until|before|unless|without))\b/iu;
const SORRY = /\b(?:unfortunately|I['’]m afraid|regret to|sorry to say|bad news)\b/i;
const LATE = /\b(?:(?:will|is|are|be|running|arrive|finish)(?: \p{L}+){0,3} late\b(?! (?:at night|in the))|delayed|(?:a|the|further|another) delay|(?:won['’]t|will not|can(?:['’]t|not)) (?:be|make|have|get)\b[^.]{0,40}\b(?:ready|done|finished|in time|here|there|until)|behind schedule|(?:has|have|will) (?:now )?slip(?:ped)?|(?:pushed|put) (?:back|off|out) (?:to|until|by)|(?:has|have|had to be|been|now) moved (?:back |out )?(?:from [^.]{2,30} )?to)\b/iu;
const MONEY = /(?:[$£€]|\b(?:aud|nzd)\b)\s?\d|\b\d[\d,.]*\s?(?:dollars|grand)\b/i;
const COSTS = /\b(?:costs?|price|quote[ds]?|total|altogether|comes? to|came to|owe|owing|owed|pay|payable|invoice|deposit|extra|more than|over budget|budget|charges?|fee)\b/i;
const NOW_DUE = /\b(?:total|altogether|comes? to|owe|owing|extra|more than|deposit|over budget|payable|to pay)\b/i;
const CLOCK = /\b\d{1,2}(?:[:.]\d{2})?\s?(?:am|pm)\b|\bnoon\b|\bmidday\b/i;
/** Told of somebody, or of another time: not said to the reader now. */
const TOLD = /\b(?:asked|said|told|wondered|reckons?|thinks?|says|wrote|heard|mentioned|explained)\b(?=.{0,30}\b(?:that|whether|if|us|me|them|him|her|he|she|they|we|I|could|can|would)\b)|^["“‘]/i;
const IF = /(?:^|[,;] ?|\b(?:and|but|even|only) )(?:if|unless|in case|whenever)\b/i;

/** What a sentence is, and how much it matters that it is seen: 4 and more is worth putting first. */
export function weigh(words: string, today: string): { is: HardIs; score: number } | null {
  const count = words.split(/\s+/).length;
  if (count < 4 || TOLD.test(words)) return null;
  const when = CLOCK.test(words) || daysSaid(words, today).some((d) => d.iso >= today) || (mayLean(words) && /\b(?:by|before|until|on|this|next|today|tomorrow|tonight|end of)\b/i.test(words));
  const long = count > 60 ? 2 : 0;
  if (ASKS.some((a) => a.test(words)) && !NICE.test(words)) return { is: 'ask', score: 5 + (when ? 2 : 0) + (MONEY.test(words) ? 1 : 0) - long };
  const over = isOver(words) && !/\b(?:has|have|is|are|will|won['’]t|can(?:['’]t|not)?)\b/i.test(words);
  // "If we can't" says what would be so, not what is.
  if (NO.test(words) && !NOT_A_NO.test(words) && !IF.test(words)) return { is: 'no', score: 5 + (SORRY.test(words) ? 1 : 0) + (when ? 0.5 : 0) - (over ? 4 : 0) - long };
  if (LATE.test(words) && !IF.test(words)) return { is: 'late', score: 4.5 + (SORRY.test(words) ? 1 : 0) + (when ? 1 : 0) - (over ? 4 : 0) - long };
  if (MONEY.test(words) && COSTS.test(words) && !IF.test(words)) return { is: 'price', score: 3 + (NOW_DUE.test(words) ? 1 : 0) + (when ? 0.5 : 0) - (over ? 3 : 0) - long };
  return null;
}

/** Words that point at something said before it. */
const POINTS = /^["“‘(]?(?:this|these|those|they|he|she|them|his|her|their|either|both|which|otherwise|if so|if not|that(?:['’]s| is| means| would| will)?|it(?:['’]s)?)\b(?! (?:would (?:be|help)|is (?:important|possible|best|time)|(?:['’]s |is )?(?:important|possible) (?:to|that)|week|month|year|morning|afternoon))|\b(?:it|them|these|those|that one|this one|the (?:other|others|latter|former|same)|both|either)\b(?! (?:would|will|is|was|looks|seems|possible|be))|\b(?:this|that)(?=[.,?;!]|$| (?:by|before|to (?:me|us)|back|until|on|for)\b)/i;
const JOINS = /^(?:so|and|but|also|then|anyway|either way|with that|however|therefore|because of that|for that reason|that said|in short|finally|lastly|one more thing|now)[,:]?\s+(?=\S)/i;
/** As it stands alone at the top. */
export const alone = (raw: string): string => {
  const said = raw.replace(/\s*\r?\n\s*(?:>\s*)*/g, ' ').trim().replace(JOINS, '').replace(/\s\^[\w-]{1,64}$/, '');
  return said.replace(/^((?:\*\*|__|[*_“"‘(])*)(\p{Ll})/u, (_, marks: string, c: string) => marks + c.toLocaleUpperCase('en-AU'));
};

/** A sentence made ready to be put first: with the one before it when it points back at that, and whether it can go. */
export function readied(page: Page, s: Said, is: Hard['is']): Hard {
  const { says } = page;
  const i = says.indexOf(s);
  const before = says[i - 1];
  const bare = s.words.replace(JOINS, '');
  const leans = POINTS.test(bare);
  const pair = leans && before?.block === s.block && !POINTS.test(before.words.replace(JOINS, '')) && before.words.split(/\s+/).length + s.words.split(/\s+/).length < 70;
  const own = pair ? [before, s] : [s];
  // The words under the same heading that would be left.
  let from = i;
  while (from > 0 && says[from].is !== 'heading') from--;
  let to = i + 1;
  while (to < says.length && says[to].is !== 'heading') to++;
  const left = says.slice(from, to).some((x) => x.is !== 'heading' && !own.includes(x));
  return { is, says: own, stands: !leans || pair, moves: left && !s.holds };
}

export function hardest(page: Page, today: string): Hard | null {
  const found = page.says.flatMap((s) => {
    const w = spoken(s) ? weigh(s.words, today) : null;
    return w ? [{ s, ...w }] : [];
  });
  const best = found.filter((f) => f.s.after >= BURIED && f.score >= 4).sort((a, b) => b.score - a.score || a.s.after - b.s.after)[0];
  if (!best) return null;
  // Something as hard, or the same thing, is said already where it is seen.
  if (found.some((f) => f.s.after < BURIED && f.score >= Math.min(best.score, 5) - 0.5)) return null;
  const key = rootsOf(best.s.words).toSorted().join(' ');
  if (page.says.some((s) => s.after < BURIED && s.is !== 'heading' && sameJob(rootsOf(s.words).toSorted().join(' '), key))) return null;
  return readied(page, best.s, best.is);
}

/** The page with that line at its top, under its name and its greeting; `keep`: it stays where it was too. */
export function putFirst(page: Page, h: Hard, keep = !h.moves): string {
  const { text } = page;
  const end = text.includes('\r\n') ? '\r\n' : '\n';
  const [from, to] = [h.says[0].from, h.says.at(-1)!.to];
  const first = alone(text.slice(from, to));
  const top = Math.min(page.top, from);
  let rest = text.slice(top);
  if (!keep) {
    const whole = page.says.filter((s) => s.block === h.says[0].block).every((s) => h.says.includes(s));
    if (whole) {
      // Its line goes with it, bullet and all, and the space it stood in closes.
      const a = text.lastIndexOf('\n', from - 1) + 1;
      const b = text.indexOf('\n', to);
      const above = text.slice(top, Math.max(top, a));
      const below = b < 0 ? '' : text.slice(b + 1);
      const gap = /(?:^|\n)[ \t]*\r?\n$/.test(above) || !above;
      rest = above + (gap ? below.replace(/^(?:[ \t]*\r?\n)+/, '') : below);
    } else {
      const above = text.slice(top, from);
      const below = text.slice(to);
      rest = /(?:^|\n)[ \t]*$|\s$/.test(above) ? above + below.replace(/^[ \t]+/, '') : above + below;
      if (/^\s*(?:\r?\n|$)/.test(below)) rest = above.replace(/[ \t]+$/, '') + below;
    }
  }
  return `${text.slice(0, top)}${first}${end}${end}${rest.replace(/^(?:[ \t]*\r?\n)+/, '')}`;
}
