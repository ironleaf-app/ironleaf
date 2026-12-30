// What a message plainly says, read on this computer: whether it asks for something to be done, is a bare go-ahead, or
// (in a reply) says a thing is done, only plans it, or hands a go-ahead back. Used for how much to look up before asking
// the model, to send a reply back once when the facts say it isn't true yet, and to know their own order when it is given.

import { saysGo } from '../../shared/said-go';

export { saysGo };

/** Whether a message plainly asks for something to be done ("Remind me…", "Can you make…"), rather than asks a question. */
export function asksForJob(words: string): boolean {
  // Something to remember about them ("I like oat milk", "Always sign off as Sam").
  if (/^\W*(?:i (?:really )?(?:like|love|prefer|hate|don['’]t like|always|never)|always|never|from now on)\b/i.test(words)) return true;
  return /(?:^|[.!?\n]\s*|\b(?:and|then|please|now)\s+)(?:(?:ok(?:ay)?|hey|hi|yes|right|so|please|just|now)[,\s]+)*(?:(?:can|could|would|will)\s+you\s+(?:please\s+)?|i(?:['’]d like| want| need) you to\s+|let['’]?s\s+|go ahead and\s+)?(?:remind|add|create|make|save|set|change|edit|update|move|rename|delete|bin|tick|untick|mark|schedule|reschedule|put|log|record|archive|remember|forget|turn|export|convert|build|design|organi[sz]e|tidy|sort|lay out|chart|catch|bring|file|link|copy|start|set ?up|search the web|look up|google|remove|get rid of|throw|chuck|trash|scrap|clear|clean|do the same|fix|bring back|restore)\b/i.test(words.trim());
}

/** A short message that points at the answer before it ("add those as tasks", "do the first two", "save that as a note"):
 *  what it means is up there, and its own words find nothing in the notes. */
export function leansBack(asked: string): boolean {
  const t = asked.trim().toLowerCase();
  if (!t || t.length > 120) return false;
  if (saysGo(t)) return true;
  // "that" and "it" only as the thing itself, never as a joining word ("the note that…", "is it raining").
  const thing = /\b(?:those|these|them|both|the (?:first|second|third|last|other|rest|top)(?: (?:one|two|three|four|few|\d+))?|all (?:of (?:it|them|those|these)|\d+)|number \d+|(?:the )?lot)\b/;
  const verb = /\b(?:add|save|put|make|turn|do|fix|send|change|update|use|write|move|log|keep|shorten|draft|show|explain|link|set|remove|delete|undo|redo|include)\s+(?:that|it|this)\b/;
  return verb.test(t) || (thing.test(t) && (asksForJob(t) || /^(?:and |ok(?:ay)?,? |yes,? |just )*(?:do|fix|apply|use|go with|take|pick|skip|leave)\b/.test(t) || t.split(/\s+/).length <= 5));
}

/** What an order is for: something taken away, moved or named again, or a fact at the top of a note set. */
export type Order = 'removes' | 'moves' | 'sets';
const VERBS: Record<Order, string> = {
  removes: String.raw`(?:delet(?:e|ing)|bin(?:ning)?|trash(?:ing)?|remov(?:e|ing)|get(?:ting)? rid of|scrap|purge|wipe|ditch|cull|dump|nuke|(?:throw|chuck|clear|clean|take|throwing|clearing|cleaning|taking)\s+(?:[\w'’]+\s+){0,6}?(?:out|away|up|off))`,
  moves: String.raw`(?:mov(?:e|ing)|renam(?:e|ing)|put|shift|file|sort|call|archiv(?:e|ing)|finish|close|tidy|organi[sz]e|merge)`,
  sets: String.raw`(?:set|setting|mark|marking|tag|tagging|untag|change|changing|make|add|give|take|turn|update|put)`,
};
const each = (say: (verbs: string) => string): Record<Order, RegExp> => ({ removes: new RegExp(say(VERBS.removes), 'i'), moves: new RegExp(say(VERBS.moves), 'i'), sets: new RegExp(say(VERBS.sets), 'i') });
const ORDERS = each((v) => String.raw`\b${v}\b`);
const NOT_TO = each((v) => String.raw`\b(?:don['’]?t|do not|never|without|instead of|rather than)\s+(?:[\w'’]+\s+){0,3}?${v}\b`);
/** Asks about doing it rather than for it: "should I delete…", "what can I bin?". */
const WONDERS = /^\W*(?:(?:ok(?:ay)?|so|and|hey|hi|well|but)[,\s]+)*(?:should|shall|(?:can|could|may|do|did|would) (?:i|we)|did|does|is|are|was|were|what|which|why|how|when|who|where|if i)\b/i;
/** Carries an order on to something else: "do the same with the others", "those too", "and the rest". */
const SAME_AGAIN = /\b(?:(?:do )?the same|the (?:rest|others?)|them all|all of them|(?:those|these|that|this|them) (?:too|as well)|as well)\b/i;
/** What an answer says when it puts such a thing to them. */
const PUTS_IT: Record<Order, RegExp> = { removes: /\b(?:delet(?:e|ed|ing)|bin(?:ned|ning)?|remov(?:e|ed|ing)|get rid of)\b/i, moves: /\b(?:mov(?:e|ed|ing)|renam(?:e|ed|ing)|archiv(?:e|ed|ing)|put away)\b/i, sets: /\b(?:mark(?:ed)?|set|tag(?:ged)?|change[sd]?|propert(?:y|ies))\b/i };

/**
 * Whether the person asked, in their own words, for something to be taken away or changed: in this message, or in the one
 * before it that this one carries on or says yes to. Their order is their yes, so it is done at once, with Undo.
 * `typed`: what they typed in this chat, the newest last. `answered`: the answer before it.
 */
export function ordered(kind: Order, typed: readonly string[], answered = ''): boolean {
  for (let i = typed.length - 1; i >= 0; i--) {
    const words = typed[i].trim();
    if (NOT_TO[kind].test(words)) return false;
    if (ORDERS[kind].test(words) && !WONDERS.test(words)) return true;
    const go = saysGo(words);
    if (go && i === typed.length - 1 && PUTS_IT[kind].test(answered)) return true;
    if (!go && !(SAME_AGAIN.test(words) && !WONDERS.test(words))) return false;
  }
  return false;
}

/** Whether taking things away is what they are talking about at all: an order, or a question about it. */
export const speaksOfRemoving = (words: string): boolean =>
  (ORDERS.removes.test(words) && !NOT_TO.removes.test(words)) || /\b(?:do without|(?:don['’]?t|no longer) need|could go|can go|not? (?:use|good) any ?more|worth keeping)\b/i.test(words);

/** A reply that says a note wasn't read, or hands the reading back ("I only saw part of them", "check them yourself"). */
export function admitsNotReading(reply: string): boolean {
  return /\b(?:i (?:have ?n['’]t|haven['’]t|did ?n['’]t|didn['’]t|could ?n['’]t|couldn['’]t|can ?not|can ?['’]t|have not|did not|could not) (?:\w+ )?(?:read|open|see|seen|check|look at)[a-z]*\b[^.\n]{0,60}\b(?:full|whole|all|text|words|contents?|inside|each|every|rest|note|them|it)|i only (?:saw|see|read|looked at|have)\b[^.\n]{0,60}\b(?:part|pieces?|start|first|snippets?|titles?|names?)|(?:open|check|read|look (?:at|through|over)) (?:it|them|each(?: one)?|those|the notes?) (?:yourself|first|before you))\b/i.test(reply);
}

const OF_THE_BUTTON = /(?:\b(?:buttons?|press(?:ing)?|click(?:ing)?|confirm(?:ation|ing)?|(?:wait(?:s|ing)?|ready) for (?:you|your|a yes)|ready to (?:go|move|be|confirm|delete)|say (?:yes|go))\b|(?:\bnot|n['’]t) (?:been )?(?:\w+ )?(?:deleted|moved|binned|removed|done|changed|renamed|gone)\b|\bnothing (?:has been|is|was|has) (?:\w+ )?(?:deleted|moved|changed|binned|removed|gone)\b)/i;
/** An answer beside a card that waits for a yes, less what it says about the button: the card says it, and once it is
 *  pressed those words would say the opposite of what is so. */
export function withoutButtonTalk(answer: string): string {
  const left = answer
    .split('\n')
    .map((line) => (OF_THE_BUTTON.test(line) ? line.split(/(?<=[.!?])\s+(?=[\p{Lu}\[“"*])/u).filter((s) => !OF_THE_BUTTON.test(s)).join(' ') : line))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  // What is left of a sentence or two that leaned on the ones that went ("They can be brought back.") says nothing alone.
  return left !== answer.trim() && left.length < 160 && /^(?:(?:they|it|both|these|those|that)(?:['’]ll| will| can|['’]d| would)|you can|if you|then|once|undo)\b/i.test(left) ? '' : left;
}

const JOINS = /(?:^|\s)(?:in|on|at|to|of|for|from|with|by|the|a|an|and|or|see|is|are|was|now|called|named|into|about|under|read|open|opened|check|update|updated|finish|start|made|added|moved|note|project|page|plus|than|as|that|your|its|\w*:)$/i;
/** An answer as it is shown: a link that only trails a sentence stands in brackets, and the notes are theirs, never ones it
 *  "was given". */
export function tidyAnswer(answer: string, isNote?: (name: string) => boolean): string {
  const trailing = /(.*?\S)[ \t]+(\[\[[^\]\n]+\]\])(?=(?:\[\^\d+\])*(?:[.;](?:\s|$)|\s*$))/g;
  const inBrackets = (line: string): string =>
    line.replace(trailing, (all, before: string, link: string) => {
      const sentence = before.split(/[.!?]\s/).at(-1)!;
      return JOINS.test(before) || /[,(“"[\]*-]$/.test(before) || sentence.split(/\s+/).length < 7 ? all : `${before} (${link})`;
    });
  return nameOnce(linkNames(withoutAppTalk(answer), isNote))
    .split('\n')
    .map((line) => (/^\s*\|/.test(line) ? line : inBrackets(line)))
    .join('\n')
    .replace(/\b(the|your) (?:notes|pieces)(?: that)? I(?: was|['’]ve been| have been) (?:given|shown|sent)\b/gi, (_, first: string) => (/^[A-Z]/.test(first) ? 'Your notes' : 'your notes'));
}

/** "[Harbour Street cafe]", with one bracket each side, is meant as a link when a note has that very name. */
export const linkNames = (answer: string, isNote?: (name: string) => boolean): string =>
  isNote ? answer.replace(/(?<![[!\]\\])\[([^\][\n^]{2,120})\](?![\](:[])/g, (all, name: string) => (isNote(name.trim()) ? `[[${name.trim()}]]` : all)) : answer;

/** What it says of a line the app gave it ("This note is from the app, not from you, so I'm treating it as information
 *  only.") is about its own workings, and nothing to the person reading. */
export const withoutAppTalk = (answer: string): string =>
  answer.replace(/(^|[.!?]\s+|\n)(?:(?:this|that|the last|the latest) (?:note|message|line|reminder|instruction) (?:is|was|came|comes) from (?:the |Ironleaf)(?:ironleaf )?(?:app|itself|,)?[^.!?\n]*[.!?]\s*)/gi, '$1').trim() || answer;

/** "The price list check [[Price list check 10 Dec]] holds…": the link is the name, so the name before it goes. */
export function nameOnce(answer: string): string {
  return answer.replace(/([^\n[\]]*?)\s*\[\[([^\]|\n]+)\]\]/g, (all, before: string, title: string) => {
    const name = title.trim().split(/\s+/);
    const said = before.split(/\s+/);
    const plain = (w: string[]) => w.join(' ').toLowerCase().replace(/[*“”"'’:]/g, '');
    for (let n = Math.min(name.length, said.length); n >= Math.min(2, name.length); n--) {
      if (plain(said.slice(-n)) !== plain(name.slice(0, n)) || !plain(said.slice(-n))) continue;
      return `${before.replace(new RegExp(`(?:\\S+\\s+){${n - 1}}\\S+$`), '')}[[${title}]]`;
    }
    return all;
  });
}

/** Whether what is in a project's folder is what they asked to see, or to be caught up on. */
export function asksForFiles(words: string): boolean {
  return /\b(?:files?|(?<!\b(?:in|to|into) (?:its|the|that|this|their|my) )folders?|documents?|drawings?|pictures?|photos?|pdfs?|spreadsheets?|workbooks?|csvs?|chang(?:e[sd]?|ing) (?:since|in|lately)|what(?:['’]s| has| is) (?:in|new|changed)|catch (?:me )?up|up to date|on (?:this|my) (?:pc|computer))\b/i.test(words);
}

/** The projects under way in a few lines, sorted by how they are going, each line with its count. */
export function projectsByHealth(all: readonly { name: string; status: string; health: string }[], most = 24): string {
  const groups = new Map<string, string[]>();
  const order = ['off track', 'at risk', 'on track'];
  for (const p of all) {
    const status = p.status.trim().toLowerCase();
    const health = p.health.trim().toLowerCase();
    const resting = /^(?:on hold|paused|parked|someday|waiting)$/.test(status);
    const key = resting ? status : order.includes(health) ? health : status && status !== 'active' ? (status.length > 24 ? 'other' : status) : 'no health set';
    groups.set(key, [...(groups.get(key) ?? []), p.name]);
  }
  const place = (k: string) => (order.includes(k) ? order.indexOf(k) : order.length);
  let left = most;
  const lines = [...groups].sort((a, b) => place(a[0]) - place(b[0])).map(([key, names]) => {
    const shown = names.slice(0, Math.max(0, left));
    left -= shown.length;
    return `${key.charAt(0).toUpperCase()}${key.slice(1)} (${names.length})${shown.length ? `: ${shown.join('; ')}` : ''}${shown.length && shown.length < names.length ? ` and ${names.length - shown.length} more` : ''}`;
  });
  return `Projects not finished yet (${all.length}):\n${lines.join('\n')}`;
}

/** A reply that only says what it is about to do ("I'll set up each project properly"). A question back, or a summary of
 *  what was done, is an answer. */
export function announcesWork(text: string): boolean {
  const t = text.trim();
  if (!t || t.length > 700 || t.includes('?')) return false;
  // A reminder's promise ("I'll remind you on Friday…") is the answer, not work still to do.
  if (/\bi['’]ll\s+remind\s+you\b|\bi\s+will\s+remind\s+you\b/i.test(t)) return false;
  const intent = /(?:^|[.!:]\s+|\n)(?:(?:ok(?:ay)?|sure|great|right|alright|understood|got it)[,.!]?\s+)?(?:i['’]ll|i will|i['’]m going to|i am going to|let me|i['’]m now going to|i['’]ll now|next,? i['’]ll|now i['’]ll|now let me|going to)\s+(?:now\s+|next\s+|then\s+|first\s+|go\s+(?:and\s+|through\s+)?)?[a-z]+/i;
  if (!intent.test(t)) return false;
  // Words of a job already done ("I've set up 11 projects", "Done", "Here's…") make it a summary, not a plan.
  return !/\b(?:i['’]ve|i have|done|finished|here(?:['’]s| is| are)|set up \d+|made \d+)\b/i.test(t);
}

/** Words that say a thing was done ("I've set a reminder"). */
export function claimsWork(text: string): boolean {
  return /\b(?:i['’]ve|i have)\s+(?:now\s+|just\s+|also\s+)?(?:enhanced|improved|expanded|extended|built|pinned|arranged|rearranged|reorganised|tidied|rewritten|added|made|created|set|saved|updated|changed|moved|renamed|ticked|deleted|removed|put|logged|noted|scheduled|recorded|written|filed)\b|\bi(?:['’]ll| will) remind\b|^\W*(?:done|added|saved|created|updated|moved|reminder set)\b[.!,:]?/i.test(text);
}

/** A reply to a question that offers to look something up when it could have looked ("I can read it if you'd like"). */
export function offersToLook(reply: string): boolean {
  return /\b(?:i can|i could|i['’]d need to|want me to|would you like me to|do you want me to|shall i|should i|if you(?:['’]d)? (?:like|want),? i(?:['’]ll| can| could))\b[^.?!\n]{0,30}\b(?:look (?:for|at|in|up|through)|read|open|pull|search|dig|check (?:the|your|that|it|whether|if))\b/i.test(reply.slice(-600));
}

/** A reply that hands a go-ahead back ("say go and I'll…", "want me to…?"). */
export function asksAgain(reply: string): boolean {
  const end = reply.slice(-600).toLowerCase();
  return /\b(say (?:go|yes)|want me to|shall i|should i|would you like me to|do you want me|tell me (?:its|the|which|where)|let me know (?:if|which|where|its)|if you(?:['’]d)? like,? i|confirm (?:and|which|that))\b/.test(end);
}

const MONTH_AT = /^(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i;
/** A day an answer calls late or past though it is still to come ("due 13 Dec, which is already past", on the 10th): that
 *  day as it is written, or ''. Only a day the words are said of directly; without a year it is the one nearest today. */
export function calledLateTooSoon(answer: string, now: Date): string {
  const text = answer.replace(/\s*\[{1,2}n?\d+\]{1,2}/g, '').replace(/[*_]/g, '');
  const late = /\b(?:(\d{4})-(\d{2})-(\d{2})|(\d{1,2})(?:st|nd|rd|th)?\s+((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*)\.?(?:,?\s+(\d{4}))?)\s*[,;:(–—-]?\s*(?:(?:which|that|and|so|it)\s+)*(?:it['’]s\s+|is\s+|has\s+|was\s+)?(?:already\s+|now\s+)*(?:past|passed|late|overdue|gone\s+by)(?=\s*(?:[.,;:)!]|$|(?:and|so|but|with)\b))/gm;
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  for (const m of text.matchAll(late)) {
    const month = m[2] ? Number(m[2]) - 1 : months.indexOf((MONTH_AT.exec(m[5] ?? '')?.[0] ?? '').toLowerCase());
    const day = Number(m[3] ?? m[4]);
    const on = (year: number): number => Date.UTC(year, month, day);
    const year = m[1] ?? m[6];
    const at = year ? on(Number(year)) : [-1, 0, 1].map((n) => on(now.getFullYear() + n)).sort((a, b) => Math.abs(a - today) - Math.abs(b - today))[0];
    if (at > today) return m[1] ? `${m[1]}-${m[2]}-${m[3]}` : `${m[4]} ${m[5]}${m[6] ? ` ${m[6]}` : ''}`;
  }
  return '';
}

/** "Wtf is this.. it looks like garbage", "what's this note about?", "explain this": about the open one and no other. */
export const asksWhatThisIs = (asked: string): boolean =>
  /^\W*(?:(?:ok|so|hey|um|and|bro|dude)\W+)*(?:(?:wtf|wth|what(?:['’]?s)?(?: (?:the|on earth|even)(?: (?:hell|fuck|heck|fucken?))?)?)(?: even)?(?: is| are)?|explain|sum up|summari[sz]e|tl;?dr(?: of)?) (?:this|it|that)\b(?! \w+ (?:in|for|about|from|with|to) )/i.test(asked) && asked.trim().split(/\s+/).length <= 14;
