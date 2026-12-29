// What an email or a message asks of you, told from its words: "Could you send me the plan by Friday?" is a task, "Send Mia
// the plan", for that Friday. Not what it asks of somebody else, not what is only politeness, and not a thing to do only if
// something else happens. Each keeps the sentence it came from. Pure; tests/find-more.test.mjs.

import { isoDay } from '../days';
import { whenIn } from '../head/when';
import { addDays, dateOf } from '../hub';
import { firstName } from '../letters';
import type { Said } from './what';

export interface AskOfYou {
  line: number;
  /** As it was said. */
  said: string;
  /** As a thing to do: "Send Mia the floor plan". */
  words: string;
  /** Who asked. */
  who: string;
  due?: string;
  time?: string;
  /** All it wants is an answer. */
  answer?: true;
}
export interface AskedOf {
  me: string | null;
  known: readonly string[];
  today: string;
  /** Said to several: only what names you, or everybody, is yours. */
  many?: boolean;
}

const VERBS = 'send|ring|call|phone|email|text|message|forward|bring|book|check|confirm|sign|fill|complete|return|pay|reply|respond|answer|review|read|choose|pick|order|update|add|put|get|drop|print|post|share|tell|ask|let|give|have|make|take|look|find|move|change|cancel|arrange|organi[sz]e|set|prepare|write|draft|finish|provide|supply|submit|collect|deliver|fix|help|keep|leave|come|meet|talk|speak|remind|transfer|upload|download|attach|approve|remove|clear|clean|lock|unlock|open|close|measure|quote|invoice|register|list|note|sort|save|scan|photograph|copy|join|attend|turn|follow|chase|pass|raise|include|decide|suggest|propose|show|explain|describe|advise|verify|test|try|use|buy|hold|wait|start|stop|begin|contact|notify|resend|recheck|revise|nominate|choose|return|donate|water|feed|paint|hang|load|unload|pack|wash|sweep|count';
const VERB = new RegExp(`^(?:${VERBS})$`, 'i');
const SOFT = '(?:please|also|just|kindly|possibly|maybe|perhaps|both|all|quickly|then|still|each)\\s+';
/** What goes before the asking and says nothing: "Also,", "One more thing:", "When you get a chance,". */
const LEAD = /^(?:(?:and|also|so|then|but|ok(?:ay)?|oh|now|next|finally|lastly|first(?:ly)?|second(?:ly)?|third(?:ly)?|p\.?\s?s\.?|quick (?:one|question)|(?:just )?one (?:more|other|last|quick) (?:thing|question)|another thing|in the meantime|meanwhile|as (?:discussed|agreed|mentioned)|if (?:you can|possible|you could|you have (?:a|the) (?:minute|moment|chance|time)|you get (?:a|the) (?:minute|moment|chance|time))|when(?:ever)? you (?:can|get|have)(?: (?:a|the) (?:minute|moment|chance|sec|second|time))?|before (?:then|that|I forget)|by the way|btw|sorry)\s*(?:[,:–—-]+\s*|\s+(?=(?:could|can|would|will|please|do|are|is|what|when|who)\b)))+/i;
const NAMED = /^@?(\p{Lu}[\p{L}’'-]+(?:\s+\p{Lu}[\p{L}’'-]+)?(?:\s*(?:,|and|&)\s*\p{Lu}[\p{L}’'-]+)*)\s*(?:[,:–—-]+\s*|\s+(?=(?:could|can|would|will|please|are|do)\b))/u;
/** Capitals at the start of a sentence that name nobody. */
const NO_ONE = /^(?:it|that|this|these|those|there|we|they|he|she|i|you|what|who|when|where|which|how|why|if|as|so|the|a|an|my|our|your|some(?:one|body)|any(?:one|body)|no(?:body| one)|or|and|but|not|only|yes|no|maybe|perhaps)\b/i;
const EVERYBODY = /^(?:all|everyone|everybody|team|folks|both|guys|hi all|people|crew)$/i;
const GREETING = /^(?:hi|hello|hey|dear|good (?:morning|afternoon|evening)|morning|kia ora|g['’]day)\b[ ,]*(.*?)[\s,!.–—-]*$/iu;

/** Never something to do, however it is put. */
const POLITE = /\b(?:please\s+(?:do\s+not|don['’]?t|find|see (?:the )?(?:attach|below|above|enclosed)|note\b|be (?:aware|advised|patient)|accept|disregard|ignore|feel free|excuse|forgive|bear with|consider the environment|refer to|visit our|click)|(?:do not|don['’]?t|never) (?:hesitate|worry|reply)|feel free|no (?:need|rush)|(?:don['’]?t|do not) (?:need|have) to|needn['’]?t|can you believe|(?:could|can) you imagine|unsubscribe|view (?:this|it) (?:email )?in|have a (?:great|good|nice|lovely)|see you|take care|speak soon|keep well|stay safe|thank you|thanks (?:for|again))\b/i;
/** Only if something else comes about: nothing to do yet. */
const ONLY_IF = /^if\s+(?!(?:you )?(?:could|can|possible)\b)[^,]*,|\b(?:if|should)\s+(?:you|there|anything|any|it|that|something)\b[^.?!]*\b(?:any|anything|questions?|problems?|issues?|trouble|concerns?|need|unsure|like (?:to|more|any)|help|wish|interested|changes?|goes wrong|wrong|late|lost|stuck|not sure)\b/i;
const HOW_ARE = /^(?:how(?:['’]s| is| are| was| did)?\s+(?:you|things|it going|everything|life|the family|your (?:day|week|weekend|holiday|break|new year|christmas))|(?:hope|trust)\b|are you (?:well|ok|okay|keeping)|did you have a (?:good|nice|great)|you know what|guess what|isn['’]?t (?:it|that)|right|ok(?:ay)?|make sense|sound good|remember me)\b/i;

const LETS: readonly RegExp[] = [
  new RegExp(`^(?:${SOFT})*(?:can|could|would|will)\\s+you\\s+(?:${SOFT})*(?:be able to\\s+|be so kind as to\\s+|make sure (?:that )?(?:you|to)\\s+)?(.+)$`, 'i'),
  new RegExp(`\\b(?:any|is there an?y?|there['’]s a)\\s+(?:chance|way)\\s+(?:that\\s+)?you\\s+(?:can|could|might)\\s+(?:${SOFT})*(.+)$`, 'i'),
  new RegExp(`\\b(?:do you think|I was hoping|I(?:['’]m| am) hoping|I wonder(?:ed)?(?: if)?|I was wondering(?: if)?|(?:it )?would (?:be|really) (?:great|good|helpful|lovely|handy|wonderful|help)(?: if)?|I['’]d (?:be grateful|appreciate it) if|we['’]d (?:be grateful|appreciate it) if|grateful if|good if|great if|helpful if|if)\\s+you\\s+(?:can|could|would|might)\\s+(?:${SOFT})*(.+)$`, 'i'),
  new RegExp(`\\b(?:I|we)(?:['’]d| would| will|['’]ll)?\\s+(?:really\\s+)?(?:need|like|love|want|ask)\\s+you\\s+(?:${SOFT})*to\\s+(?:${SOFT})*(.+)$`, 'i'),
  new RegExp(`\\b(?:are you|would you be|will you be)\\s+(?:${SOFT})*able\\s+to\\s+(?:${SOFT})*(.+)$`, 'i'),
  new RegExp(`\\byou(?:['’]ll| will)?\\s+(?:${SOFT})*(?:need to|have to|must|should|are to)\\s+(?:${SOFT})*(.+)$`, 'i'),
  new RegExp(`(?:^|[,;]\\s*)(?:please\\s+)?(?:(?:don['’]?t|do not) forget to|remember to|be sure to|make sure (?:that )?(?:to|you))\\s+(?:${SOFT})*(.+)$`, 'i'),
  new RegExp(`\\bwould it be (?:possible|ok|okay|alright) (?:for you )?to\\s+(?:${SOFT})*(.+)$`, 'i'),
  new RegExp(`(?:^|[,;–—]\\s*|\\b(?:so|and|but|then)\\s+)(?:please|kindly)\\s+(?:${SOFT})*(?:can|could|would|will)?\\s*(?:you\\s+)?(?:${SOFT})*(.+)$`, 'i'),
];
const MIND = new RegExp(`\\b(?:would|do) you mind\\s+(?:${SOFT})*(\\p{L}+)ing\\s+(.+)$`, 'iu');
/** "What I need from you is the signed form": the thing is wanted, and no word says how it gets there. */
const WANTS = /\b(?:I|we)(?:['’]ll| will| do)?\s+(?:still\s+|just\s+|also\s+|only\s+)?(?:need|require|am waiting (?:on|for)|are waiting (?:on|for)|haven['’]?t (?:got|had|received))\s+((?:the|your|a|an|\d+)\s+.+?)\s+from you\b(.*)$/i;

/** Errands somebody goes out on: the day in one is the day it is done. */
const MOVES = /^(?:pick|drop|bring|come|meet|ring|call|phone|collect|deliver|open|lock|water|take|set|visit)\b/i;
const third: readonly [RegExp, string][] = [[/\bI(?:['’]m| am)\b/g, 'is'], [/\bI(?:['’]ve| have)\b/g, 'has'], [/\bI(?:['’]ll| will)\b/g, 'will'], [/\bI(?:['’]d| would)\b/g, 'would'], [/\bI (need|want|like|think|know|get|see|use|keep)\b/g, '$1s']];

/** Its words as a thing to do, with whoever asked named in place of "me", and its day taken off the end. */
export function asJob(rest: string, who: string, day: string, bare = false): Pick<AskOfYou, 'words' | 'due' | 'time'> {
  const name = who ? firstName(who) : '';
  let s = rest.replace(/[\s?!.]+$/, '')
    .replace(/[,\s–—-]+(?:please|pls|thanks|thank you|cheers|ta|if (?:you can|possible|that['’]?s (?:ok|okay|alright|all right|fine|easy)|you (?:have|get) (?:a|the) (?:chance|minute|moment|time))|when(?:ever)? you (?:can|get|have)(?: (?:a|the) (?:chance|minute|moment|sec|time))?|as soon as (?:possible|you can)|asap|at your (?:earliest )?convenience|if you wouldn['’]?t mind)$/gi, '')
    .replace(/\s+(?:so (?:that )?|because |as |since |and (?:then )?)(?:I|we)(?:['’](?:ll|m|re|d|ve)| (?:can|could|will|am|are|have|need|know))\b.*$/i, '')
    .replace(/,?\s+(?:that|which) would (?:be|really) (?:great|good|lovely|helpful|wonderful|help)\b.*$/i, '')
    .trim();
  const when = whenIn(s, dateOf(day), false);
  const about = /^(?:let|tell|ask|confirm|check|answer|decide|say)\b.*\b(?:if|whether|when|which|what|about|that)\b/i.test(s) && !when.by;
  const ends = when.rest.length < s.length - 1 && s.toLowerCase().startsWith(when.rest.toLowerCase().slice(0, Math.max(6, when.rest.length - 12)));
  // "Pick up the bunting on Thursday from the shop": the day is in the middle, and it is when to go. "Ring them about the
  // party on Saturday": the day is the party's.
  const on = /^(.*?)\b(?:on|this|next)\s+(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*day\b/i.exec(s);
  const its = !!on && /\b(?:about|for|from|of|with|that|which)\b/i.test(on[1]);
  const goes = !!on && !its && MOVES.test(s);
  const due = when.due && !about && (when.by || (ends && !its) || goes) && when.due >= day ? when.due : undefined;
  if (due && ends) s = when.rest;
  s = s.replace(/\s+(?:by|on|before|at|for|until)$/i, '').replace(/[\s,;:–—-]+$/, '');
  if (name) {
    for (const [re, to] of third) s = s.replace(re, `${name} ${to}`);
    let first = 0;
    s = s.replace(/\b(?:my|our)\b/gi, `${name}’s`).replace(/\b(?:me|us|I|we)\b/g, () => (first++ ? 'them' : name)).replace(/\b(?:myself|ourselves)\b/gi, 'themselves');
  } else if (!bare) s = s.replace(/\b(?:me|us)\b/g, 'them');
  return { words: s.charAt(0).toLocaleUpperCase('en-AU') + s.slice(1), ...(due && { due, ...(when.time && { time: when.time }) }) };
}

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase() || firstName(a).toLowerCase() === firstName(b).toLowerCase();

/** Everything asked of you in what was said, in the order it was said, each once. */
export function asksIn(said: readonly Said[], { me, known, today, many = false }: AskedOf): AskOfYou[] {
  const out: AskOfYou[] = [];
  const seen = new Set<string>();
  const isMe = (n: string) => !!me && same(n, me);
  let mine: boolean | null = null;
  let under: string | null = null;
  for (const s of said) {
    if (s.foot || isMe(s.who)) { under = null; continue; }
    const day = s.day ?? today;
    let words = s.words.replace(/^["“‘(]+/, '').trim();
    const greet = GREETING.exec(words);
    if (greet && words.split(/\s+/).length < 9 && !/\?/.test(words)) {
      const names = greet[1].split(/\s*(?:,|&|\band\b)\s*/i).filter((n) => /^\p{Lu}/u.test(n));
      mine = !names.length || !me || EVERYBODY.test(greet[1]) ? null : names.some(isMe);
      continue;
    }
    // "Hi Sam, could you…" on one line.
    const inline = /^(?:hi|hello|hey|dear|morning)\s+(\p{Lu}[\p{L}’'-]+(?:\s+(?:and|&)\s+\p{Lu}[\p{L}’'-]+)?)\s*[,–—-]\s*(?=\S)/iu.exec(words);
    if (inline) { words = words.slice(inline[0].length); if (me) mine = inline[1].split(/\s+(?:and|&)\s+/).some(isMe); }
    // A heading over a list: "Could you please:", then what.
    const item: string | null = under;
    if (/:$/.test(words) && /\b(?:(?:can|could|would|will) you|please|need you to|need from you|to do|asks? (?:of|for) you)\b/i.test(words)) { under = /\bneed from you\b/i.test(words) ? 'thing' : 'job'; continue; }
    if (item && !/^\p{L}/u.test(words)) under = null;
    let to: boolean | null = null;
    words = words.replace(LEAD, '');
    const named = NAMED.exec(words);
    if (named && !NO_ONE.test(named[1]) && !VERB.test(named[1].split(/\s/)[0]) && (known.some((k) => same(k, named[1].split(/\s*(?:,|and|&)\s*/)[0])) || isMe(named[1].split(/\s*(?:,|and|&)\s*/)[0]) || EVERYBODY.test(named[1]) || words.startsWith('@') || /^(?:could|can|would|will|please)\b/i.test(words.slice(named[0].length)))) {
      const names = named[1].split(/\s*(?:,|and|&)\s*/);
      // Nobody says which of them is you: then a name the notes know, or somebody else in the chat, isn't.
      to = EVERYBODY.test(named[1]) || (me ? names.some(isMe) : !names.every((n) => known.some((k) => same(k, n)) || said.some((x) => x.who && same(x.who, n))));
      words = words.slice(named[0].length).replace(LEAD, '');
    }
    if (to === false || (to === null && (mine === false || (many && !!me)))) continue;
    if (POLITE.test(words) || ONLY_IF.test(words)) continue;
    const put = (job: Pick<AskOfYou, 'words' | 'due' | 'time'>, answer?: true) => {
      const key = job.words.toLowerCase();
      if (job.words.split(/\s+/).length < 2 || seen.has(key)) return;
      seen.add(key);
      out.push({ line: s.line, said: s.words, who: s.who, ...job, ...(answer && { answer }) });
    };
    const mind = MIND.exec(words);
    if (mind) { put(asJob(`${/^(?:hav|mov|giv|writ|tak|mak|com|chang|updat|arrang|organis|organiz|leav|clos|shar|prepar|choos|not|sav|us)$/i.test(mind[1]) ? `${mind[1]}e` : mind[1].replace(/(.)\1$/, (d) => (/ll|ss/i.test(d) ? d : d[0]))} ${mind[2]}`, s.who, day)); continue; }
    const m = LETS.map((re) => re.exec(words)).find(Boolean);
    if (m) {
      const verb = /^\p{L}+/u.exec(m[1])?.[0] ?? '';
      // "Would you be free", "you should see the garden": not an errand, and the first of them wants an answer.
      if (VERB.test(verb) && !/^(?:let|take) (?:it|this) (?:be|as)\b|^have (?:a|any|been|seen|had)\b/i.test(m[1])) { put(asJob(m[1], s.who, day)); continue; }
    }
    const first = /^\p{L}+/u.exec(words)?.[0] ?? '';
    if (!words.endsWith('?') && VERB.test(first) && !/^\S+\s+(?:is|are|was|were|has|of|out)\b/i.test(words) && !/^(?:have|look|leave|note|help|list|test|use|text|book|check)\s*$/i.test(words) && (item === 'job' || /\s/.test(words))) { put(asJob(words, s.who, day)); continue; }
    const wants = WANTS.exec(words);
    if (wants) { put(asJob(`Send ${s.who ? 'me' : 'them'} ${wants[1]}${wants[2]}`, s.who, day)); continue; }
    if (item === 'thing' && words.split(/\s+/).length < 14) { put(asJob(`Send ${s.who ? 'me' : 'them'} ${words.replace(/^\p{Lu}(?=\p{Ll})/u, (c) => c.toLocaleLowerCase('en-AU'))}`, s.who, day)); continue; }
    if (/\?["”’)]*$/.test(words) && !HOW_ARE.test(words) && words.split(/\s+/).length > 2 && s.who && (/\byou(?:r|rs|['’]\w+)?\b/i.test(words) || /^(?:is|are|do|does|did|has|have|what|when|which|where|who|how|will|shall|should|can|could|would|any)\b/i.test(words)))
      put({ words: `Answer ${firstName(s.who)}: ${words.replace(/^\p{Lu}(?=\p{Ll})/u, (c) => c.toLocaleLowerCase('en-AU'))}` }, true);
  }
  return out;
}

/** "Two asks of you": how many, for a sentence. */
export const soonest = (asks: readonly AskOfYou[], today = isoDay(new Date())): string | undefined => asks.flatMap((a) => (a.due && a.due >= addDays(today, 0) ? [a.due] : [])).sort()[0];
