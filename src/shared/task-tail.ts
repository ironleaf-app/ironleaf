// What stands after the dash of a line of work ("Order the tins — Sam · by Friday"): who has it, by when, or neither.
// The one reading of it, for the page, Tasks, a project's steps and the people's pages alike. A dash is also how
// people write ("Deadline 12 Jan — send the pallet back if nobody answers"), so words after one are only somebody's name
// when they could be one. Anything else is the rest of the line's own words, and stays with them.
// Pure, and it reads nothing but the marks, so anything may use it.

import { ANY_MARK, unmarked } from './step-marks';

const DASH = /\s+[—–]\s+/g;
/** Where one part of a tail ends: a middot, another dash, or a comma before a day's lead word. */
const PART_END = /\s+·\s+|\s+[—–]\s+|,\s*(?=(?:by|due)\s+)/i;
/** A day, or the words that lead up to one. */
const DAY_LEAD = /^(?:(?:by|due)\b|(?:before|on|until|from|no later than|next|this)\s+(?:the\s+)?(?:\d|\[\[|(?:today|tomorrow|tonight|yesterday|week|month|opening|lunch|end|start|noon)\b|(?:mon|tue|wed|thu|fri|sat|sun|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b)|(?:today|tomorrow|tonight|yesterday)\b|(?:mon|tue|wed|thu|fri|sat|sun|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?\s+\d)/i;
/** Words between the names of one owner: "Head of Retail", "Ana de la Cruz", "Sam and June", "Sam from accounts". */
const BETWEEN = /^(?:and|or|of|the|a|an|to|in|at|for|from|with|on|de|da|di|du|del|della|la|le|van|von|der|den|ten|ter|bin|al|el|y|&|\+|\/)$/i;
/** How somebody who has no name written starts: "the electrician", "my sister", "not assigned". */
const SOMEBODY = /^(?:the|a|an|my|our|your|his|her|their|me|i|us|we|you|him|them|team|everyone|everybody|anyone|someone|somebody|nobody|whoever|not|no|unassigned|tbc|tbd|both|all)$/i;
/** Never the start of a name in lower case: what to do, or how the sentence goes on. */
const GOES_ON = /^(?:ask|book|bring|buy|call|cancel|chase|check|clear|close|confirm|decide|do|email|fix|find|get|give|hand|keep|let|look|make|move|needs?|order|pay|pick|put|read|remove|reply|return|ring|send|set|sign|start|stop|take|talk|tell|test|try|turn|update|use|wait|waiting|write|as|because|but|if|is|it|its|just|now|only|so|still|then|there|these|they|this|those|was|were|when|where|which|while|who|will|with no|without|yet|already|also|and|or)$/;

/** Whether words could name who has a line of work: a person, several, or somebody said another way. */
export function couldBeWho(said: string): boolean {
  if (/\[\[[^\]]+\]\]/.test(said) || /^@\S/.test(said.trim())) return true;
  // Marked words, money, an address or a file are something being said, not somebody.
  if (/`|\*\*|__|==|[$£€=]|:\/\/|\w\.\w{2,}(?:\/|$)|\\/.test(said)) return false;
  const bare = said.replace(/\([^)]*\)/g, ' ').replace(/(?:^|\s)#[\p{L}\d/_-]+/gu, ' ').replace(/→.*$/, '').trim();
  if (!bare) return true;
  const words = bare.split(/[\s,;]+/).filter(Boolean);
  if (/[!?]$/.test(bare) || (/\.$/.test(bare) && words.length > 2 && !/^\p{Lu}/u.test(words[words.length - 1]))) return false;
  if (words.length === 1) return true;
  const first = words[0].replace(/[^\p{L}\p{N}'’&+/-]/gu, '');
  const capital = (w: string) => /^[^\p{L}\p{N}]*(?:\p{Lu}|\p{Lo}|\p{Lt})/u.test(w);
  const names = words.filter(capital).length;
  const joining = words.filter((w) => BETWEEN.test(w)).length;
  if (!capital(first)) {
    if (GOES_ON.test(first)) return false;
    if (SOMEBODY.test(first)) return words.length <= 5;
    // "sam okafor" in a hurry; "ana and june"; but not "keep the old one warm".
    return words.length - joining <= 2;
  }
  // Up to four words may say somebody ("Kitchen staff", "The new manager"); a longer run has to be mostly names.
  return words.length <= 4 || names >= (words.length - joining) / 2;
}

/** Nothing but a day, as a line of work can open with. */
const ONLY_DAY = /^\s*(?:\p{L}{3,9},?\s+)?(?:\d{4}-\d{2}-\d{2}|\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?(?:,?\s+\d{4})?)\s*$/iu;

/** The tail of a line of work, as a match of the whole of it from its dash (1: what stands after it), or null when no
 *  dash in it is followed by who has it or by when. The first such dash counts, so a sentence with a dash of its own
 *  can still end in its owner: "Deadline 12 Jan — send the pallet back — Sam · by Friday". */
export function taskTail(text: string): RegExpExecArray | null {
  DASH.lastIndex = 0;
  for (let at = DASH.exec(text); at; at = DASH.exec(text)) {
    const rest = text.slice(at.index + at[0].length);
    if (!rest.trim()) return null;
    // "2027-01-12 — Pay the roofer": the day it opens with is not the work, and the work is not who does it.
    if (ONLY_DAY.test(text.slice(0, at.index))) continue;
    const part = rest.split(PART_END)[0].trim();
    const said = ANY_MARK.test(part) ? unmarked(part) : part;
    if (!said || DAY_LEAD.test(said) || /^\d/.test(said) || couldBeWho(said)) {
      return Object.assign([text.slice(at.index), rest] as unknown as RegExpExecArray, { index: at.index, input: text });
    }
  }
  return null;
}
