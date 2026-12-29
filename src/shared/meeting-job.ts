// What came of a meeting, past its own notes: which of the project's tasks it finished, which days it moved, where the
// project stands now, and the follow-up email. The assistant says what it heard; every change here rests on words that
// were really said (looked for in the transcript, never taken on trust), and all of it waits in pencil until the person
// keeps it. The email's lists are made from the note itself, so the two can't disagree. Pure: no files, no window.

import { splitStood } from './meets/stood';
import { dateOf, isIsoDay } from './hub';
import { datesSaid, dueSupported, transcriptSupport, wholeSentences } from './meeting-notes';
import { sameJob, sameSubject, sameWhat } from './meetings';
import { isNearKey, isSameKey, lineKeyOf, splitLineIdentity, stepKeyOf } from './one-task';
import { plainText } from './plain-text';
import { HEALTHS, type Project, type ProjectEdit } from './project-file';
import { rescheduleEdit } from './project-hub';
import { clockSeconds, stamp } from './recorder';
import { ownerCompatible } from './today-count';
import { whenInLine, type MeetingRec } from './work-meetings';
import { isoDay as isoDate } from './days';
import { isoDay, readDay, todayDay } from './timeline';

/** Words from the meeting that say a thing, and when they were said (seconds into that recording). */
export interface Said {
  quote: string;
  at: number | null;
  part: number;
}

export type ChangeKind = 'done' | 'day' | 'date' | 'health' | 'progress' | 'risk' | 'update';

/** One thing the meeting changes in its project. */
export interface JobChange {
  id: string;
  kind: ChangeKind;
  /** Left out by the person: seen, and not done when the rest is kept. */
  on: boolean;
  /** The task, day or risk as it is written; empty for the rest. */
  what: string;
  /** The task's own line, to find it again. */
  task?: { path: string; line: number; text: string };
  /** What it was. */
  from?: string;
  /** What it becomes: a day (YYYY-MM-DD), a health, a per cent, a risk's level, the update's words. */
  to: string;
  why?: string;
  said?: Said;
}

export interface MeetingJob {
  /** When it was worked out (ms). */
  at: number;
  /** The project it is for. `guessed`: the note didn't say, its words did. */
  project: { path: string; name: string; guessed?: true } | null;
  changes: JobChange[];
  /** How the email opens, in the assistant's words. Its lists come from the note. */
  opening: string;
  /** Email addresses its people's notes give, by name. */
  emails: Record<string, string>;
  /** The email once the person has changed it: theirs from then on. */
  letter?: { subject: string; text: string };
  /** Why the assistant's part is missing, or what it couldn't read, in words. */
  error?: string;
  left?: string;
  /** Kept: when, what it did in words, and the email as it stood. */
  kept?: { at: number; words: string; letter: { subject: string; text: string } };
}

// ── Asking ───────────────────────────────────────────────────────────────────────────────────────────────────────────

export const MEETING_JOB_SYSTEM = `You finish a meeting for Ironleaf, a notes app. The meeting's notes are written already. You are given those notes, what was said (each line starts with its time), and the project the meeting is for: its open tasks, key dates and risks, each with a number. Work out what the meeting changed in that project.

Write:
- tasks: every open task in the list, in its order, none left out. For each, look through what was said for it first: "quote" is the last thing said about it that shows how it stands, and "at" the time that line starts with ("12:03"); leave both empty when nobody spoke of it. Then, going by that quote, "now" is "done" when it says the job is finished, "moved" when it gives it another day, or its first one, and "open" for all the rest. Finished means finished: "nearly there", "basically done", "I'll do it tomorrow" and "we still need to" are open. One called finished and later found not to be is open, and so is one they decided not to do. A day somebody expects it by ("he'll have it signed Monday") is another day, and so is the day somebody it waits on can come instead ("the painter can't do Friday, he'll be here the Friday after" moves the painting a week). "day" (for moved) is the new day as YYYY-MM-DD, worked out from the meeting's date.
- dates: every key date in the list, the same way. "now" is "moved" when it was given another day, else "same". Again the last thing said counts: one that was talked about and left where it was is the same.
- health: how the whole project is going. "quote" is the last thing anybody said about that ("we're on track", "we're behind", "there's no slack left", "we won't make it", "I'm worried about the finish"), empty when nobody did: one problem in one part is a risk, not this. Then "to" is on track, at risk or off track, and "why" one short sentence. Leave "to" empty when nobody said, or when it is how it stands now.
- progress: only when someone said how far along the whole project is. "to" is the number out of 100, "quote" the words. Leave "to" empty otherwise. Never work one out yourself.
- risks: up to 3 new problems raised that could hold the project up or cost it real money, and that aren't in its risks. Leave out small ones and matters of taste. "what" is one short sentence, "level" medium or high, "quote" the words.
- update: one or two plain sentences for the project's log, for somebody who wasn't there: what moved, and where it stands. Start with what matters, never with "In this meeting" or "The team".

Every "quote" is copied exactly from one line of what was said, never from the written notes, which put it in other words. 5 to 25 words, without the speaker's name, and "at" is that line's time. Leave out any change you have no quote for. Only what was said: never add names, days, figures or reasons. A "Speaker N" is never a name to write, and a task's or date's number (T1, D2) is never written in the update. Plain Australian English, no filler, no exclamation marks. When the meeting is for no project, leave it all empty.

Reply with JSON only, no other text, in exactly this shape:
{"tasks":[{"task":"T1","at":"12:03","quote":"…","now":"done"},{"task":"T2","at":"","quote":"","now":"open"},{"task":"T3","at":"14:40","quote":"…","now":"moved","day":"2026-01-31"}],"dates":[{"date":"D1","at":"","quote":"","now":"same"},{"date":"D2","at":"20:15","quote":"…","now":"moved","day":"2026-02-28"}],"health":{"at":"","quote":"","to":"","why":""},"progress":{"at":"","quote":"","to":""},"risks":[{"what":"…","level":"medium","at":"12:03","quote":"…"}],"update":"…"}`;

/** An open task of the project's, with the number the assistant knows it by. */
export interface AskedTask {
  id: string;
  path: string;
  line: number;
  text: string;
  title: string;
  who: string;
  due: string | null;
}
/** A key date, or the day the project is due (`index` -1). */
export interface AskedDate {
  id: string;
  index: number;
  what: string;
  iso: string | null;
  when: string;
}

/** The project's open tasks to ask about: never this meeting's own, the soonest first. */
export function tasksToAsk(tasks: readonly { path: string; line: number; text: string; words: string; due: string | null; done: boolean; reminder?: boolean; project: string | null }[], project: string, meeting: string, now: Date, most = 60): AskedTask[] {
  return tasks
    .filter((t) => !t.done && !t.reminder && t.project === project && t.path !== meeting)
    .sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.path.localeCompare(b.path) || a.line - b.line)
    .slice(0, most)
    .map((t, i) => {
      const { title, owner } = splitLineIdentity(t.words, now);
      return { id: `T${i + 1}`, path: t.path, line: t.line, text: t.text, title: plainText(title) || plainText(t.words), who: plainText(owner), due: t.due };
    });
}

/** Its days still ahead, and the day it is due. Those behind it that never happened are asked about too. */
export function datesToAsk(p: Project, today: string, most = 20): AskedDate[] {
  const ref = readDay(today) ?? todayDay();
  const iso = (words: string | undefined) => {
    const day = readDay(words, ref);
    return day === null ? null : isoDay(day);
  };
  const own = p.dates.flatMap((d, index) => (/\b(done|finished|complete[d]?|signed|cancelled)\b/i.test(d.status ?? '') ? [] : [{ index, what: plainText(d.what), iso: iso(d.when), when: d.when }]));
  const due = iso(p.due);
  // The day it is due is often a key date of its own ("Opening day"): moving that one moves both.
  return [...own, ...(due && !own.some((d) => d.iso === due) ? [{ index: -1, what: `${p.name} is due`, iso: due, when: p.due! }] : [])].slice(0, most).map((d, i) => ({ id: `D${i + 1}`, ...d }));
}

/** The project as the assistant reads it: how it stands, and what can change, numbered. */
export function projectForJob(p: Project, tasks: readonly AskedTask[], dates: readonly AskedDate[], may: (path: string) => boolean = () => true): string {
  const list = (title: string, lines: string[]) => (lines.length ? `${title}:\n${lines.join('\n')}` : `${title}: none`);
  return [
    `Project: ${p.name}`,
    `How it stands now: ${p.health || 'not said'}${p.progress === undefined ? '' : `, ${p.progress}% written down as done`}`,
    ...(p.summary ? [`About it: ${wholeSentences(plainText(p.summary), 600)}`] : []),
    list('Open tasks', tasks.filter((t) => may(t.path)).map((t) => `${t.id} ${t.title}${t.who ? ` (${t.who})` : ''}${t.due ? `, due ${t.due}` : ''}`)),
    list('Key dates', dates.map((d) => `${d.id} ${d.what}: ${d.iso ?? (d.when || 'no day yet')}`)),
    list('Risks already written', p.risks.filter((r) => !r.closed).slice(0, 20).map((r) => `- ${plainText(r.what)}`)),
    ...(p.updates[0] ? [`Its last update: ${wholeSentences(plainText(p.updates[0].what), 400)}`] : []),
  ].join('\n');
}

// ── Whether it was really said ───────────────────────────────────────────────────────────────────────────────────────

/** A line of what was said, and which recording it is in. */
export interface HeardLine {
  text: string;
  at: number | null;
  part: number;
}

const bareWords = (s: string): string[] => s.toLowerCase().replace(/[’']/g, '').split(/[^\p{L}\p{N}%$]+/u).filter(Boolean);
const LONGEST = 220;

/** Words that carry no meaning of their own, for telling whether two lines say the same thing. */
const LITTLE = new Set('a an the and or but so of to in on at for with by from as is are was were be been being it its thats this that these those there here we i you he she they them us our your my his her their me not no yes yeah have has had do does did will would can could just also very really about up out off over all one ones both now then than more most im ive ill were theyre weve get got'.split(' '));
/** The words that say what a line is about, in one form ("tiles" and "tile", "North aisle's"). */
export const telling = (s: string): string[] => s.toLowerCase().replace(/[’']s\b/g, '').replace(/[’']/g, '').split(/[^\p{L}\p{N}]+/u).filter((w) => w && !LITTLE.has(w)).map((w) => (w.length > 3 ? w.replace(/(?:ies|ied|y)$/, 'i').replace(/(?<=..[^aeiou])ed$|(?<!s)s$/, '') : w));
export const sentencesIn = (line: string): string[] => (line.replace(/\s+/g, ' ').trim().match(/[^.!?]+(?:[.!?](?=\d)[^.!?]*)*[.!?]*\s*/g) ?? [line]).map((x) => x.trim()).filter(Boolean);

/** Where a quote was said: the line it was copied from, its words as they stand there. A few words' difference is let by
 *  (a small model tidies as it copies). One put in other words (it read them in the written notes) is found by what it
 *  is about, or by the time it gave when the line said then is about the same thing; what was really said there is what
 *  counts. Null: nobody said that. */
function findSaid(quote: unknown, lines: readonly HeardLine[], time?: unknown): { said: Said; index: number } | null {
  const words = typeof quote === 'string' ? quote.slice(0, 600) : '';
  const want = bareWords(words);
  if (want.length < 3) return null;
  let best = { index: -1, share: 0 };
  for (const [index, line] of lines.entries()) {
    const has = bareWords(line.text);
    if (` ${has.join(' ')} `.includes(` ${want.join(' ')} `)) {
      best = { index, share: 1 };
      break;
    }
    const pool = new Map<string, number>();
    for (const w of has) pool.set(w, (pool.get(w) ?? 0) + 1);
    let n = 0;
    for (const w of want) if ((pool.get(w) ?? 0) > 0) (pool.set(w, pool.get(w)! - 1), n++);
    if (n / want.length > best.share) best = { index, share: n / want.length };
  }
  if (best.share < 0.8) {
    const about = [...new Set(telling(words))];
    if (about.length < 3) return null;
    const then = clockSeconds(String(time ?? '').replace(/[^\d:]/g, ''));
    let there = { index: -1, share: 0 };
    best = { index: -1, share: 0 };
    for (const [index, line] of lines.entries()) {
      const has = new Set(telling(line.text));
      const share = about.filter((w) => has.has(w)).length / about.length;
      if (share > best.share) best = { index, share };
      if (then !== null && line.at === then && share > there.share) there = { index, share };
    }
    if (best.share < 0.7) best = there;
    if (best.index < 0 || best.share * about.length < 2 || best.share < 0.2) return null;
  }
  const line = lines[best.index];
  return { said: { quote: sayingOf(line.text, words), at: line.at, part: line.part }, index: best.index };
}
/** The words a quote stands on, as they were said. */
export const whereSaid = (quote: unknown, lines: readonly HeardLine[], time?: unknown): Said | null => findSaid(quote, lines, time)?.said ?? null;

/** The sentences of a line that hold the quoted words, whole: never cut in the middle of one, and never another thing
 *  the same breath went on to ("The school's is sent. The dentist's I can't do yet."). */
function sayingOf(line: string, quote: string): string {
  const all = sentencesIn(line);
  if (all.length < 2) return wholeSentences(line.replace(/\s+/g, ' ').trim(), LONGEST) || line.trim();
  const wanted = new Set(telling(quote).length ? telling(quote) : bareWords(quote));
  const score = all.map((x) => new Set((telling(quote).length ? telling(x) : bareWords(x)).filter((w) => wanted.has(w))).size);
  const top = Math.max(...score);
  // Every sentence it copied is in, a short one too ("Knocked that over yesterday."), and all between them.
  const copied = ` ${bareWords(quote).join(' ')} `;
  const held = all.map((x, i) => score[i] * 2 > top || copied.includes(` ${bareWords(x).join(' ')} `));
  const [from, to] = [held.indexOf(true), held.lastIndexOf(true)];
  const whole = top ? all.slice(from, to + 1).join(' ') : line;
  return whole.length <= LONGEST ? whole : wholeSentences(all[score.indexOf(top)], LONGEST);
}

const DAY_WORDS = '(?:mon|tues|wednes|thurs|fri|satur|sun)day|tomorrow|tonight|next|then|end of';
/** Words that say a thing is still to do, whatever the assistant made of them. */
const STILL_TO_DO = new RegExp(`\\b(?:not|never|nearly|almost|half|havent|hasnt|isnt|arent|wasnt|didnt|dont|cant|wont|yet to|still (?:to|need|needs|have|has|got)|needs? to|have to|has to|got to|must|should|can you|could you|would you|will you|waiting (?:on|for)|by (?:${DAY_WORDS}))\\b`);
const COMING = /\b(?:will|going to|gonna|about to|plan to|planning to)\b/;
const HAPPENED = /\b(?:done|finished|sent|signed|paid|booked|chosen|chose|picked|ordered|delivered|installed|confirmed|approved|complete|completed|sorted|closed|passed|landed|arrived|painted|hung|fixed|filed|lodged|submitted|published|launched|shipped|in place|went (?:out|in|up|live|through)|came (?:in|through|back)|all good|ticked off|wrapped up|happened)\b/;
/** Left as it was, which is neither finished nor moved: "the about page is fine where it is". */
const LEFT_ALONE = /\b(?:(?:where|as|how) (?:it is|its|they are|theyre)|stays?|staying|leave|leaving|no change|same as|no rush|no hurry|dropped|scrap(?:ped)?)\b/;
/** The old day put beside the new one, "the fifth of February, not the thirtieth of January": that is no job undone. */
const oldDaySaid = /\bnot (?:on )?(?:the )?(?:\d{1,2}(?:st|nd|rd|th)?|(?:four|fif|six|seven|eigh|nin|ten|eleven|twelf|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twentie|thirtie)th|(?:twenty|thirty)[ -]?\w+(?:st|nd|rd|th)|(?:mon|tues|wednes|thurs|fri|satur|sun)day)\b/g;
/** Whether the words say a thing is finished. */
export function saysDone(quote: string): boolean {
  // "We'll" is "we will" before its mark goes: "printed as well" is finished.
  const said = bareWords(quote.replace(/[’']ll\b/gi, ' will')).join(' ').replace(oldDaySaid, '');
  if (LEFT_ALONE.test(said) && !HAPPENED.test(said)) return false;
  return !STILL_TO_DO.test(said) && (HAPPENED.test(said) || !COMING.test(said));
}

/** Whether a job is handed out again at this meeting, which says it isn't finished. "I've booked the inspection", then
 *  "ring the council before the inspection", is a new job about a finished one: the verb said to be over isn't the new one. */
const handedOutAgain = (title: string, quote: string, given: readonly { what: string }[]): boolean => {
  const verb = (x: string) => bareWords(x.trim())[0];
  return given.some((g) => sameJob(g.what, title) && !(verbOver(title, quote) && verb(g.what) !== verb(title)));
};

/** Words that take back a thing called finished. */
const TAKEN_BACK = /\b(?:not (?:(?:all|quite|actually|really|even|fully) )*(?:in|done|finished|there|here|right|complete|ready|sorted|paid|sent|signed|booked|up|on)|isnt|arent|wasnt|werent|hasnt|havent|never (?:came|went|got|happened)|missing|(?:cant|cannot|dont|wouldnt) (?:call|count|say|tick)|take that back|redo|fell through)\b/;
/** Whether something said later about a task takes back that it was finished: "going back to the tiles, they're not all
 *  in". `what`: the task's own words, its verb left out. */
export function takenBack(what: string, index: number, lines: readonly HeardLine[]): boolean {
  const about = new Set(telling(what.trim().replace(/^\S+\s+/, '')));
  return lines.slice(index + 1).some((l) => {
    const all = sentencesIn(l.text);
    const from = all.findIndex((x) => telling(x).some((w) => about.has(w)));
    return from >= 0 && all.slice(from, from + 2).some((x) => !x.endsWith('?') && TAKEN_BACK.test(bareWords(x).join(' ')));
  });
}
/** Words about how a whole project is going, not about one thing in it. */
const HOW_IT_GOES = /\b(?:on track|off track|back on|at risk|behind|ahead|(?:running|too|be|going to be) late|slack|no way we|(?:wont|cant|not going to|never going to) (?:make|hit|finish|get there)|in trouble|under control|(?:good|bad|great|rough|poor) (?:shape|spot|place)|worr(?:y|ies|ied|ying)|slipp?(?:s|ed|ing)?|stalled|stuck|on hold|blown|touch and go)\b/;

/** What somebody says when it's going badly, or well: for a standing whose own quote was about one thing in it. */
const GOES_BADLY = /\b(?:off track|not on track|at risk|(?:running|too|going to be) late|(?:no|any) slack|no way we|(?:wont|cant|not going to|never going to) (?:make|hit|finish|get there|be ready)|in trouble|(?<!\b(?:not|isnt|arent|never) (?:\w+ )?)(?:behind|worr(?:ied|ies|ying)|slipping|stalled)|(?:bad|rough) (?:shape|spot|place)|touch and go)\b/;
const GOES_WELL = /(?<!\b(?:not|isnt|arent|never|longer) )\b(?:on track|under control|(?:good|great) (?:shape|spot|place)|going well|right on time)\b/;
/** The line where somebody said how the whole thing is going, when the one quoted doesn't: the last that says it. */
function whereItGoes(to: string, lines: readonly HeardLine[]): Said | null {
  const says = to === 'on track' ? GOES_WELL : GOES_BADLY;
  const line = lines.findLast((l) => sentencesIn(l.text).some((x) => !x.endsWith('?') && says.test(bareWords(x).join(' '))));
  const words = line && sentencesIn(line.text).find((x) => !x.endsWith('?') && says.test(bareWords(x).join(' ')));
  return line && words ? { quote: wholeSentences(words, LONGEST) || words, at: line.at, part: line.part } : null;
}

/** What a verb is once it is over: "accept" is "accepted". */
export const pastOf = (verb: string): string => PAST[verb] ?? (verb.endsWith('e') ? `${verb}d` : /[^aeiou]y$/.test(verb) ? `${verb.slice(0, -1)}ied` : `${verb}ed`);
const PAST: Record<string, string> = { pay: 'paid', send: 'sent', buy: 'bought', choose: 'chosen', write: 'written', make: 'made', do: 'done', build: 'built', hang: 'hung', find: 'found', put: 'put' };
/** Whether the words say a task's own verb is over: "the electrician's booked, he's coming on the sixteenth" finishes
 *  "Book the electrician"; the sixteenth is when he comes, not the booking's new day. */
function verbOver(task: string, quote: string): boolean {
  const verb = (bareWords(task)[0] ?? '').toLowerCase();
  if (verb.length < 2 || !saysDone(quote)) return false;
  const past = pastOf(verb);
  return past !== verb && bareWords(quote).includes(past);
}

const NUMBER: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, a: 1, an: 1, another: 1 };
/** "Pushed out a week", "ten days later": how many days, when the words say so. */
function shiftSaid(quote: string): number | null {
  const m = /\b(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|an?|another)(?: more)? (day|week|fortnight|month)s?\b/.exec(bareWords(quote).join(' '));
  if (!m) return null;
  const n = NUMBER[m[1]] ?? Number(m[1]);
  return n * { day: 1, week: 7, fortnight: 14, month: 30 }[m[2] as 'day']!;
}

/** Whether the words give a thing this new day: the day itself said, or how far it moved. */
export function saysDay(quote: string, day: string, had: string | null, meeting: string): boolean {
  if (!monthAgrees(quote, day)) return false;
  // A weekday with no date to it is one near: "Friday" is never the one three weeks off.
  if (onlyWeekday(quote) && shiftSaid(quote) === null && (dateOf(day).getTime() - dateOf(meeting).getTime()) / 86_400_000 > 14) return false;
  if (dueSupported(day, transcriptSupport([{ at: 0, text: quote }]), meeting)) return true;
  const shift = had ? shiftSaid(quote) : null;
  if (shift === null) return false;
  const apart = Math.abs(Math.round((dateOf(day).getTime() - dateOf(had!).getTime()) / 86_400_000));
  return shift >= 28 && shift % 30 === 0 ? Math.abs(apart - shift) <= 3 : apart === shift;
}

const TENS: Record<string, number> = { ten: 10, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
/** The parts of a whole said out loud: "70 per cent", "sixty-five percent", "halfway", "three quarters". */
export function partsSaid(quote: string): number[] {
  const said = bareWords(quote.replace(/(\d)\s*%/g, '$1 percent')).join(' ').replace(/\bper cent\b/g, 'percent');
  const out: number[] = [];
  for (const m of said.matchAll(/\b(\d{1,3}|(?:ten|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?: (?:one|two|three|four|five|six|seven|eight|nine))?) percent\b/g)) {
    const [tens, ones] = m[1].split(' ');
    out.push(/^\d/.test(m[1]) ? Number(m[1]) : TENS[tens] + (ones ? NUMBER[ones] : 0));
  }
  if (/\b(?:halfway|half way|half done)\b/.test(said)) out.push(50);
  if (/\bthree quarters\b/.test(said)) out.push(75);
  if (/\btwo thirds\b/.test(said)) out.push(67);
  if (/\b(?:a|one) third\b/.test(said)) out.push(33);
  if (/\b(?:a|one) quarter\b/.test(said)) out.push(25);
  return out.filter((n) => n >= 0 && n <= 100);
}

// ── Tasks the project had already ────────────────────────────────────────────────────────────────────────────────────

/** The project's open task that one given out at the meeting is, by the rule every list folds the two by. */
function hadAlready<T extends { title: string; who: string }>(a: { what: string; who?: string }, tasks: readonly T[]): T | undefined {
  const line = lineKeyOf(`${plainText(a.what)}${a.who ? ` — ${plainText(a.who)}` : ''}`);
  const about = tellingKey(plainText(a.what));
  return line
    ? (tasks.find((t) => { const step = stepKeyOf({ what: t.title, who: t.who }); return isSameKey(step, line) || isNearKey(step, line); })
      // The same words but for the little ones ("the fixtures list off the league"), and nobody else's.
      ?? tasks.find((t) => !!about && tellingKey(t.title) === about && (!a.who || !t.who || ownerCompatible(plainText(a.who), t.who))))
    : undefined;
}
/** What a task is about, in any order and without its little words. Empty when too little is said to tell two apart. */
const tellingKey = (what: string): string => { const w = [...new Set(telling(what))].sort(); return w.length < 3 ? '' : w.join(' '); };
/** The tasks given out that the project didn't have. */
export const newToIt = <A extends { what: string; who?: string }>(given: readonly A[], tasks: readonly { title: string; who: string }[]): A[] => given.filter((a) => !hadAlready(a, tasks));
/** One it had already, given out again with another day: the project's own line takes that day, or it would stay late. */
export function givenAgain(given: readonly { what: string; who?: string; due?: string; done?: boolean }[], tasks: readonly AskedTask[], changes: readonly JobChange[], meeting = ''): Omit<JobChange, 'id'>[] {
  const out: Omit<JobChange, 'id'>[] = [];
  for (const a of given) {
    const t = a.due && !a.done ? hadAlready(a, tasks) : undefined;
    // "I'm back in there today" is no earlier day for it to be due.
    if (!t || t.due === a.due || (a.due === meeting && !!t.due && t.due > meeting) || [...changes, ...out].some((c) => c.task?.path === t.path && c.task.line === t.line)) continue;
    out.push({ kind: 'day', on: true, what: t.title, task: { path: t.path, line: t.line, text: t.text }, ...(t.due ? { from: t.due } : {}), to: a.due!, why: 'Given out again at this meeting, for this day.' });
  }
  return out;
}

// ── Reading the answer ───────────────────────────────────────────────────────────────────────────────────────────────

export interface JobFacts {
  /** The meeting's day. */
  date: string;
  lines: readonly HeardLine[];
  tasks: readonly AskedTask[];
  dates: readonly AskedDate[];
  project: Project | null;
  /** The tasks it gave out: something handed out here isn't finished here. */
  given: readonly { what: string; who?: string; due?: string; done?: boolean }[];
  /** Everything the assistant was shown, for the figures in what it writes. */
  shown: string;
}

const text = (v: unknown, max: number): string => (typeof v === 'string' ? wholeSentences(v.replace(/[\x00-\x1f\x7f]/g, ' ').replace(/\[\[|\]\]/g, '').replace(/\s+/g, ' ').trim(), max) : '');
const rows = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : []);
const one = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

const SMALL = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const SCALE: Record<string, number> = { hundred: 100, thousand: 1000, grand: 1000, million: 1e6 };
/** The numbers said in words, as figures: "eighteen hundred" is 1800, "two and a half thousand" 2500. */
export function numbersSaid(text: string): Set<string> {
  const out = new Set<string>();
  let [sum, run, open] = [0, 0, false];
  const end = () => {
    if (open) out.add(String(sum + run));
    [sum, run, open] = [0, 0, false];
  };
  const words = text.toLowerCase().replace(/[’']/g, '').split(/[^\p{L}\p{N}.,]+/u).map((w) => w.replace(/[.,]+$/, ''));
  for (const [i, w] of words.entries()) {
    const small = SMALL.indexOf(w);
    const plain = small >= 0 ? small : (TENS[w] ?? (/^\d{1,3}(\.\d+)?$/.test(w) && SCALE[words[i + 1]] ? Number(w) : -1));
    if (plain >= 0) {
      // "Twenty two" runs on; "two four" is two numbers.
      if (open && run % 100 !== 0 && !(run % 10 === 0 && plain > 0 && plain < 10)) end();
      [run, open] = [run + plain, true];
    } else if (open && w === 'half' && words[i - 1] === 'a' && words[i - 2] === 'and') run += 0.5;
    else if (open && SCALE[w] === 100) run *= 100;
    else if (open && SCALE[w]) [sum, run] = [sum + run * SCALE[w], 0];
    else if (!(open && (w === 'and' || (w === 'a' && words[i + 1] === 'half')))) end();
  }
  end();
  return out;
}

/** The days of a month said in words: "the twenty-second" is 22. */
const daysSaid = (shown: string): Set<string> => transcriptSupport([{ at: 0, text: shown }]).numbers;

/** Its sentences that only use figures it was shown, written or said ("eighteen hundred" is 1,800), and no voice by its
 *  number. */
export function soundSentences(words: string, shown: string): string {
  const has = new Set(shown.replace(/(\d),(?=\d{3})/g, '$1').match(/\d+/g) ?? []);
  let said: Set<string> | null = null;
  const known = (figure: string) => has.has(figure) || has.has(String(Number(figure))) || (said ??= new Set([...numbersSaid(shown), ...daysSaid(shown)])).has(String(Number(figure)));
  // A sum done right on figures beside it is as good as said: "$42,500 up front, not $30,000: $12,500 short".
  const worked = (n: string, all: readonly string[]) => all.some((a, i) => all.some((b, k) => i !== k && a !== n && b !== n && Number(b) >= 100 && known(a) && known(b) && (Number(a) - Number(b) === Number(n) || Number(a) + Number(b) === Number(n))));
  return (words.match(/[^.!?]+(?:[.!?](?=\d)[^.!?]*)*[.!?]*\s*/g) ?? []).filter((s) => !/\bspeaker \d/i.test(s) && (s.replace(/(\d),(?=\d{3})/g, '$1').match(/\d+/g) ?? []).every((n, _i, all) => n.length < 2 || known(n) || worked(n, all))).join('').trim();
}

/** The numbers it knew the tasks by are no words for a person: "…, so T2 is done" goes, a bare one becomes its name. */
export const withoutNumbers = (words: string, known: readonly { id: string; title: string }[]): string =>
  words
    .replace(/\s*\((?:task |date )?[TD]\d{1,2}(?:(?:,| and) [TD]\d{1,2})*\)/g, '')
    .replace(/,? (?:so|which|and so|meaning|completing|finishing|closing)\b[^,.;]*\b[TD]\d{1,2}\b[^,.;]*/g, '')
    .replace(/\b(?:task |date )?([TD]\d{1,2})\b/g, (all, id: string) => { const x = known.find((k) => k.id === id); return x ? `“${x.title}”` : all; });

const STANDS = /\b(on|off) track\b|\bat risk\b/i;
/** Words that put the project somewhere it isn't being put ("so it is now off track") don't belong beside it: that part
 *  goes, or its sentence. */
export function inStep(words: string, health: string | undefined): string {
  if (!health) return words;
  const wrong = (s: string) => { const m = STANDS.exec(s); return !!m && m[0].toLowerCase() !== health.trim().toLowerCase(); };
  return sentencesIn(words).map((s) => {
    if (!wrong(s)) return s;
    const less = s.replace(/,? (?:so|and|which|putting|leaving|meaning)\b[^,.;]*\b(?:(?:on|off) track|at risk)\b[^.;]*/i, '');
    return less !== s && !wrong(less) && telling(less).length > 2 ? less.replace(/[,;\s]*([.!?])?$/, (_m, end?: string) => end ?? '.') : '';
  }).filter(Boolean).join(' ');
}

/** Its sentences with the part that is wrong taken out, or gone altogether when what is left doesn't stand by itself. */
export function withoutParts(words: string, wrong: (part: string) => boolean): string {
  return sentencesIn(words).map((s) => {
    if (!wrong(s)) return s;
    const parts = s.split(/(?:,|;)\s+(?:(?:and|but|while|though)\s+)?|\s+(?:but|while|though)\s+/);
    const left = parts.filter((x) => !wrong(x));
    // Two things in one sentence, one of them finished: no part of it says so of the other.
    if (left.length === parts.length) return s;
    // Only a part that stands by itself is kept: it has to say something of its own.
    if (left.length !== parts.length - 1 || !left.length || !/\b(?:is|are|was|were|has|have|had|will|moves?|moved|stays?|goes|went|still|needs?|agreed|wants?|open|opens|slips?|slipped)\b/.test(left[0])) return '';
    const kept = left.join(', ').trim();
    return cap(kept).replace(/[,;\s]*([.!?])?$/, (_m, end?: string) => end ?? '.');
  }).filter(Boolean).join(' ');
}

/** Nothing is told as finished that wasn't: the part of a sentence that says so of a task still open ("The tiles and the
 *  floor are finished, and the inspection has moved") is left out, and the rest stands. `open`: those tasks' words. */
export function notFinished(words: string, open: readonly string[]): string {
  const about = open.map((t) => { const w = telling(t.trim().replace(/^\S+\s+/, '')); return w.length ? w : telling(t); }).filter((w) => w.length);
  if (!about.length) return words;
  const wrong = (part: string) => {
    const has = new Set(telling(part));
    return HAPPENED.test(bareWords(part).join(' ')) && !STILL_TO_DO.test(bareWords(part).join(' ')) && about.some((w) => w.filter((x) => has.has(x)).length * 2 >= w.length);
  };
  return withoutParts(words, wrong);
}

/** A greeting, a sign-off or a list has no place in the opening: the email has its own. */
export const openingOf = (words: string) => words.replace(/^(?:hi|hello|hey|dear|good (?:morning|afternoon))\b[^,.!]{0,60}[,.!]\s*/i, '').replace(/\s*(?:kind |warm |best )?(?:regards|cheers|thanks|thank you),?(?:\s+\p{L}+)?[.!]?$/iu, '').replace(/!/g, '.').replace(/\s*\bHere(?: is|’s|'s| are) (?:who|what)[^.:]*[.:]?\s*$/i, '').trim().replace(/[,;]\s*(?:(?:so|and)\s*)?$/, '.').replace(/^\p{Ll}/u, (c) => c.toLocaleUpperCase('en-AU'));

const WEEK = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
/** Whether the only day said is a weekday: no number or month with it. */
const onlyWeekday = (quote: string): boolean => {
  const words = bareWords(quote);
  return words.some((w) => WEEK.includes(w)) && !daysSaid(quote).size && !/\d|\b(?:month|year|end of)\b/i.test(quote) && !MONTH_SAID.test(quote);
};
const MONTH_SAID = /\b(?:January|February|March|April|May|June|July|August|September|October|November|December|Christmas|New Year)\b/;
/** "He can't do this Friday, he'll be here the Friday after": a week on from that Friday, worked out here. */
export function weekdayAfter(quote: string, had: string | null, meeting: string): string | null {
  const m = new RegExp(`\\b(${WEEK.join('|')}) after\\b(?! (?:that|this|next|the|new|christmas|easter|we|he|she|they|i|you|it)\\b)`).exec(bareWords(quote).join(' '));
  if (!m || !onlyWeekday(quote)) return null;
  const want = WEEK.indexOf(m[1]);
  const from = had && dateOf(had).getDay() === want && had >= meeting ? dateOf(had) : dateOf(meeting);
  const on = (from.getDay() === want && had && isoDate(from) === had ? 0 : ((want - from.getDay() + 7) % 7 || 7)) + 7;
  return isoDate(new Date(from.getFullYear(), from.getMonth(), from.getDate() + on));
}

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** Where a month is named, it has to be the day's own: "the first of March" is not the first of January. */
const monthAgrees = (quote: string, day: string): boolean => {
  const named = MONTH_NAMES.filter((m) => new RegExp(`\\b${m}\\b`).test(quote));
  return !named.length || named.includes(MONTH_NAMES[Number(day.slice(5, 7)) - 1]);
};
/** How many lines back a thing was last named, from the line that gives a day: nought when it is in that line. */
function namedBack(what: string, index: number, lines: readonly HeardLine[]): number {
  const about = new Set(telling(what.trim().replace(/^\S+\s+/, '')));
  for (let n = 0; n <= Math.min(index, 12); n++) if (telling(lines[index - n].text).some((w) => about.has(w))) return n;
  return 99;
}

/** The new day said a line or so after the words about the thing ("There's no way the roof goes on before Christmas." "So
 *  when?" "Fifteenth of January."): the line that says it. Only when those words name the thing, and the day has a date
 *  to it: else the day may be another thing's. */
function dayNearby(found: { said: Said; index: number }, what: string, day: string, lines: readonly HeardLine[], meeting: string): Said | null {
  const about = new Set(telling(what));
  if (!telling(found.said.quote).some((w) => about.has(w))) return null;
  for (const l of lines.slice(found.index, found.index + 5)) {
    const x = sentencesIn(l.text).find((y) => !y.endsWith('?') && !onlyWeekday(y) && monthAgrees(y, day) && daysSaid(y).has(String(Number(day.slice(8)))) && dueSupported(day, transcriptSupport([{ at: 0, text: y }]), meeting));
    if (x) return { quote: sayingOf(l.text, x), at: l.at, part: l.part };
  }
  return null;
}

/** The new day said just before the words that settled it ("She's asked for the Thursday." "Fine by me."): the line that
 *  says it, when the thing was named there or in the lines leading up to it. */
function dayAgreed(index: number, what: string, day: string, had: string | null, lines: readonly HeardLine[], meeting: string): Said | null {
  // "The photographer" is about "Take the photos".
  const near = (line: string) => telling(what.trim().replace(/^\S+\s+/, '')).some((a) => a.length > 4 && telling(line).some((w) => w.startsWith(a)));
  for (let n = index - 1; n >= Math.max(0, index - 3); n--) {
    const x = sentencesIn(lines[n].text).find((y) => !y.endsWith('?') && saysDay(y, day, had, meeting));
    if (x) return near(lines[n].text) || namedBack(what, n, lines) <= 3 ? { quote: sayingOf(lines[n].text, x), at: lines[n].at, part: lines[n].part } : null;
  }
  return null;
}

/** A task or key date that can be given another day. */
interface MovedItem {
  id: string;
  what: string;
  had: string | null;
  t?: AskedTask;
}
const NOT_THEN = /\b(?:cant|cannot|wont|not going to|no longer|isnt|not)\b/;
/** What a thing is called that nothing else in the list is: "scaffold" of "Put up the scaffold". Its verb is left out. */
function ownWords(x: MovedItem, items: readonly MovedItem[]): string[] {
  const words = (i: MovedItem) => telling(i.what.trim().replace(/^\S+\s+/, ''));
  const others = new Set(items.filter((i) => i !== x).flatMap(words));
  return words(x).filter((w) => w.length > 3 && !others.has(w));
}
/** Whether a line names it. "The photographer" is about "Take the photos". */
const namesIt = (x: MovedItem, items: readonly MovedItem[], line: string): boolean => {
  const has = telling(line);
  return ownWords(x, items).some((a) => has.some((w) => w === a || (a.length > 4 && w.startsWith(a))));
};
/** Which thing the words quoted for one are about: another, when they name that one and not this, or when that one was
 *  named since this was ("the roof…", "So when?", "Fifteenth of January" is no scaffold's). */
function itemMeant(x: MovedItem, at: { said: Said; index: number }, items: readonly MovedItem[], lines: readonly HeardLine[]): MovedItem {
  if (namesIt(x, items, at.said.quote) || namesIt(x, items, lines[at.index].text)) return x;
  const named = items.filter((i) => i !== x && namesIt(i, items, at.said.quote));
  if (named.length) return named.length === 1 ? named[0] : x;
  const back = (i: MovedItem) => { for (let n = 1; n <= Math.min(at.index, 6); n++) if (namesIt(i, items, lines[at.index - n].text)) return n; return 99; };
  const mine = back(x);
  const nearer = items.filter((i) => i !== x && back(i) < mine);
  return mine < 99 && nearer.length === 1 && back(nearer[0]) <= 3 ? nearer[0] : x;
}
/** Words that name another thing in full ("the menu boards go up on the nineteenth", given for the coffee order), where
 *  nobody had spoken of this one: that other thing. */
function plainlyOther(x: MovedItem, at: { said: Said; index: number }, items: readonly MovedItem[], lines: readonly HeardLine[]): MovedItem | null {
  if ([at.said.quote, ...lines.slice(Math.max(0, at.index - 6), at.index + 1).map((l) => l.text)].some((l) => namesIt(x, items, l) || telling(x.what).some((w) => telling(l).includes(w)))) return null;
  const has = new Set(telling(at.said.quote));
  const whole = items.filter((i) => { const own = ownWords(i, items); return i !== x && own.length > 1 && own.every((w) => has.has(w)); });
  return whole.length === 1 ? whole[0] : null;
}
/** The one new day in the words, when the assistant gave none: "no point on the twenty-second, I've asked for the
 *  thirteenth of January". Null when there are two, or none. */
function daySaidIn(quote: string, had: string | null, meeting: string): string | null {
  const [y, m, today] = meeting.split('-').map(Number);
  const days = datesSaid(quote).map(({ day, month }) => {
    const on = month ? new Date(month < m || (month === m && day < today) ? y + 1 : y, month - 1, day) : new Date(y, day < today ? m : m - 1, day);
    return on.getDate() === day ? isoDate(on) : '';
  }).filter((d) => d && d !== had);
  return new Set(days).size === 1 ? days[0] : null;
}

/** A day gone by the time of the meeting is the next one of that date: said in December, "the twenty-second of January"
 *  is next year's, whatever year it was given. */
export function dayAhead(day: string, meeting: string): string {
  if (!isIsoDay(day) || day >= meeting) return day;
  const next = [0, 1].map((n) => `${Number(meeting.slice(0, 4)) + n}${day.slice(4)}`).find((d) => isIsoDay(d) && d >= meeting);
  return next && (Date.parse(next) - Date.parse(meeting)) / 86_400_000 < 200 ? next : day;
}

/** What the assistant said, less everything that wasn't said at the meeting. Null: not an answer at all. */
export function readJobReply(reply: unknown, f: JobFacts): { changes: JobChange[] } | null {
  if (!reply || typeof reply !== 'object' || Array.isArray(reply)) return null;
  const r = reply as Record<string, unknown>;
  const changes: JobChange[] = [];
  const add = (c: Omit<JobChange, 'id' | 'on'>) => changes.push({ id: `c${changes.length + 1}`, on: true, ...c });
  const find = <T extends { id: string }>(list: readonly T[], id: unknown) => list.find((x) => x.id.toLowerCase() === String(id ?? '').trim().toLowerCase());
  const p = f.project;
  // Tasks it called finished that the words don't bear out: neither the log nor the email may say so either.
  const still: string[] = [];
  const wordsOf = (v: unknown) => notFinished(inStep(withoutNumbers(soundSentences(text(v, 420), f.shown), [...f.tasks, ...f.dates.map((d) => ({ id: d.id, title: d.what }))]), changes.find((c) => c.kind === 'health')?.to ?? p?.health), still);
  if (p) {
    const over = new Set<string>();
    const now = (x: Record<string, unknown>, is: string) => String(x.now ?? '').trim().toLowerCase() === is;
    for (const d of rows(r.tasks).filter((x) => now(x, 'done'))) {
      const t = find(f.tasks, d.task);
      const at = t && findSaid(d.quote, f.lines, d.at);
      // The same job handed out again at this meeting is plainly not finished, nor is one taken back later on.
      if (!t || over.has(t.id)) continue;
      if (!at || !saysDone(at.said.quote) || handedOutAgain(t.title, at.said.quote, f.given) || takenBack(t.title, at.index, f.lines)) {
        still.push(t.title);
        continue;
      }
      over.add(t.id);
      add({ kind: 'done', what: t.title, task: { path: t.path, line: t.line, text: t.text }, to: 'done', ...(t.who ? { why: t.who } : {}), said: at.said });
    }
    const moves: { change: Omit<JobChange, 'id' | 'on'>; back: number }[] = [];
    const items: MovedItem[] = [...f.tasks.map((t) => ({ id: t.id, what: t.title, had: t.due, t })), ...f.dates.map((d) => ({ id: d.id, what: d.what, had: d.iso }))];
    const itemOf = (x: Record<string, unknown>) => { const known = find(f.tasks, x.task) ?? find(f.dates, x.date); return known && items.find((i) => i.id === known.id); };
    /** Moves a thing to a day, when the words say so. Whether they did. */
    const move = (x: MovedItem, m: Record<string, unknown>, given: string): boolean => {
      const { t, had } = x;
      const found = findSaid(m.quote, f.lines, m.at);
      const words = found?.said.quote ?? '';
      // A day the notes have for the same job was worked out here from the words said ("next Friday"): it goes first.
      const day = (t && f.given.find((g) => g.due && !g.done && hadAlready(g, [t]))?.due) || weekdayAfter(words, had, f.date) || (isIsoDay(given) ? dayAhead(given, f.date) : daySaidIn(words, had, f.date) ?? '');
      if (over.has(x.id) || !found || !isIsoDay(day) || day === had || day < f.date) return false;
      let said: Said | null = found.said;
      if (t && verbOver(t.title, said.quote) && !handedOutAgain(t.title, said.quote, f.given) && !takenBack(t.title, found.index, f.lines)) {
        over.add(t.id);
        add({ kind: 'done', what: t.title, task: { path: t.path, line: t.line, text: t.text }, to: 'done', ...(t.who ? { why: t.who } : {}), said });
        return true;
      }
      if (!saysDay(said.quote, day, had, f.date)) said = dayNearby(found, x.what, day, f.lines, f.date) ?? dayAgreed(found.index, x.what, day, had, f.lines, f.date);
      if (!said) return false;
      over.add(x.id);
      const back = namedBack(x.what, found.index, f.lines);
      moves.push({ back, change: { kind: t ? 'day' : 'date', what: x.what, ...(t ? { task: { path: t.path, line: t.line, text: t.text } } : {}), ...(had ? { from: had } : {}), to: day, said } });
      return true;
    };
    const claims = [...rows(r.tasks), ...rows(r.dates)].filter((x) => now(x, 'moved')).flatMap((m) => { const x = itemOf(m); const at = findSaid(m.quote, f.lines, m.at); return x ? [{ x, m, about: at ? itemMeant(x, at, items, f.lines) : x, other: at && plainlyOther(x, at, items, f.lines) }] : []; });
    for (const { x, m, about, other } of claims) {
      const day = typeof m.day === 'string' ? m.day.trim() : '';
      // Two mixed up, each with words about the other: "the scaffold mob can't come Monday" given for the roof, and the
      // roof's day for the scaffold. The words say which is which.
      const swapped = about !== x && claims.some((c) => c.x === about && c.about === x);
      if (!swapped && other) { if (!claims.some((c) => c.x === other)) move(other, m, day); }
      else if (!swapped) move(x, m, day);
      else move(about, m, saysDay(findSaid(m.quote, f.lines, m.at)!.said.quote, day, about.had, f.date) ? day : '');
    }
    // One it passed over, in words that leave no doubt: "The press bloke can't do this Friday, he'll be here the Friday after."
    for (const x of items) {
      if (over.has(x.id) || !x.had || [...rows(r.tasks), ...rows(r.dates)].some((m) => itemOf(m) === x && String(m.quote ?? '').trim())) continue;
      const line = f.lines.find((l) => sentencesIn(l.text).some((s) => !s.endsWith('?') && NOT_THEN.test(bareWords(s).join(' ')) && namesIt(x, items, s) && weekdayAfter(s, x.had, f.date)));
      if (line) move(x, { quote: sentencesIn(line.text).find((s) => namesIt(x, items, s) && weekdayAfter(s, x.had, f.date)), at: line.at === null ? '' : stamp(line.at) }, '');
    }
    // One line giving one day to two things is about the one named last ("the roof…", "So when?", "Fifteenth of January").
    for (const { change, back } of moves) if (!moves.some((x) => x.back < back && x.change.said!.at === change.said!.at && x.change.said!.quote === change.said!.quote)) add(change);
    const health = one(r.health);
    const to = String(health.to ?? '').trim().toLowerCase();
    if ((HEALTHS as readonly string[]).includes(to) && to !== (p.health ?? '').trim().toLowerCase()) {
      const quoted = whereSaid(health.quote, f.lines, health.at);
      const said = quoted && (HOW_IT_GOES.test(bareWords(quoted.quote).join(' ')) ? quoted : whereItGoes(to, f.lines));
      const why = soundSentences(text(health.why, 240), f.shown);
      if (said) add({ kind: 'health', what: '', ...(p.health ? { from: p.health } : {}), to, ...(why ? { why } : {}), said });
    }
    const progress = one(r.progress);
    const n = Number(String(progress.to ?? '').replace(/%$/, '').trim() || NaN);
    const saidPart = n >= 0 && n <= 100 ? whereSaid(progress.quote, f.lines, progress.at) : null;
    // The number as said, worked out here: "two thirds" is 67, whether it came back as 66 or 66.7.
    const part = saidPart && partsSaid(saidPart.quote).find((x) => Math.abs(x - n) <= 1);
    if (saidPart && part !== null && part !== undefined && part !== p.progress) add({ kind: 'progress', what: '', ...(p.progress === undefined ? {} : { from: String(p.progress) }), to: String(part), said: saidPart });
    for (const x of rows(r.risks).slice(0, 3)) {
      const what = soundSentences(text(x.what, 200), f.shown).replace(/\.$/, '');
      const said = what ? whereSaid(x.quote, f.lines, x.at) : null;
      if (!said || p.risks.some((k) => sameSubject(k.what, what) || sameJob(k.what, what)) || changes.some((c) => c.kind === 'risk' && sameWhat(c.what) === sameWhat(what))) continue;
      const level = String(x.level ?? '').toLowerCase();
      if (level === 'low') continue;
      add({ kind: 'risk', what, to: /^(medium|high)$/.test(level) ? level : 'medium', said });
    }
    const update = wordsOf(r.update);
    if (update) add({ kind: 'update', what: '', to: update });
  }
  return { changes };
}

/** Answers for the parts of a long meeting, as one: a thing said twice is one change, and the last word wins. */
export function mergeJobReplies(parts: readonly { changes: JobChange[] }[], again: (changes: readonly JobChange[]) => Omit<JobChange, 'id'>[] = () => []): { changes: JobChange[] } {
  const by = new Map<string, JobChange>();
  for (const { changes } of parts)
    for (const c of changes) {
      const key = c.kind === 'risk' ? `risk ${sameWhat(c.what)}` : c.task ? `task ${c.task.path}:${c.task.line}` : `${c.kind} ${c.what}`;
      // Finished in one part and moved in another: finished.
      if (by.get(key)?.kind !== 'done') by.set(key, c);
    }
  const order: ChangeKind[] = ['done', 'day', 'date', 'health', 'progress', 'risk', 'update'];
  const all = [...by.values(), ...again([...by.values()])].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
  let risks = 0;
  return { changes: all.filter((c) => c.kind !== 'risk' || ++risks <= 3).map((c, i) => ({ ...c, id: `c${i + 1}` })) };
}

/** The project's log line when the assistant had none: how the meeting's own summary begins. */
export const updateFrom = (summary: string): string => {
  const all = plainText(summary).match(/[^.!?]+(?:[.!?](?=\d)[^.!?]*)*[.!?]*\s*/g) ?? [];
  return wholeSentences(all.slice(0, 2).join('').trim(), 420);
};

// ── Which project ────────────────────────────────────────────────────────────────────────────────────────────────────

const COMMON = new Set(['open', 'launch', 'launching', 'project', 'plan', 'planning', 'move', 'moving', 'with', 'from', 'into', 'build', 'building', 'make', 'making', 'the', 'and', 'for', 'new', 'our', 'work', 'team', 'meeting', 'review', 'update', 'setup']);

/** The project a meeting's words are about, when its note doesn't say: named outright, or most of its name's own words
 *  said, and no other project close behind. Null when it isn't plain. */
export function guessProject<P extends { name: string }>(title: string, said: string, projects: readonly P[]): P | null {
  const [head, body] = [title, said].map((s) => ` ${bareWords(s).join(' ')} `);
  const scored = projects.map((p) => {
    const all = bareWords(p.name);
    const whole = ` ${all.join(' ')} `;
    const own = [...new Set(all.filter((w) => w.length > 3 && !COMMON.has(w)))];
    if (!own.length) return { p, score: 0 };
    const inHead = own.filter((w) => head.includes(` ${w} `)).length;
    const inAll = own.filter((w) => head.includes(` ${w} `) || body.includes(` ${w} `)).length;
    return { p, score: (head.includes(whole) ? 5 : body.includes(whole) ? 3 : 0) + (inAll === own.length && own.length > 1 ? 2 : 0) + Math.min(2, inHead) };
  }).sort((a, b) => b.score - a.score);
  return scored[0] && scored[0].score >= 2 && scored[0].score > (scored[1]?.score ?? 0) + 0.5 ? scored[0].p : null;
}

// ── Making the changes ───────────────────────────────────────────────────────────────────────────────────────────────

/** The kept changes as the project's own edits, against how its page reads now. A task that lives in another note comes
 *  back in `elsewhere`; one that is no longer there, or no longer open, in `gone`. */
export function jobEdits(changes: readonly JobChange[], p: Project, at: { path: string; from: string; /** The meeting's day, for the log. */ date: string; now: Date }): { edits: ProjectEdit[]; elsewhere: JobChange[]; gone: JobChange[] } {
  const edits: ProjectEdit[] = [];
  const [elsewhere, gone]: [JobChange[], JobChange[]] = [[], []];
  const today = todayDay(at.now);
  for (const c of changes) {
    if (!c.on) continue;
    if (c.task && c.task.path !== at.path) {
      elsewhere.push(c);
      continue;
    }
    if (c.kind === 'done' || c.kind === 'day') {
      const want = sameWhat(c.what);
      const index = p.next.findIndex((n) => !n.done && sameWhat(plainText(splitLineIdentity(n.what, at.now).title) || n.what) === want);
      const day = readDay(c.to);
      const edit: ProjectEdit | null = index < 0 ? null : c.kind === 'done' ? { kind: 'change', list: 'next', index, item: { done: true } } : day === null ? null : rescheduleEdit(p, { kind: 'next', index }, day, today);
      if (edit) edits.push(edit);
      else gone.push(c);
    } else if (c.kind === 'date') {
      const day = readDay(c.to);
      const index = p.dates.findIndex((d) => sameWhat(plainText(d.what)) === sameWhat(c.what));
      const due = p.due ? readDay(p.due) : null;
      if (day === null) gone.push(c);
      else if (index >= 0) {
        edits.push(rescheduleEdit(p, { kind: 'date', index }, day, today)!);
        // "Opening day" is the day the project is due: the two move together.
        if (due !== null && c.from && isoDay(due) === c.from) edits.push({ kind: 'set', field: 'due', value: c.to });
      } else if (due !== null && c.from === isoDay(due)) edits.push({ kind: 'set', field: 'due', value: c.to });
      else gone.push(c);
    } else if (c.kind === 'health') edits.push({ kind: 'set', field: 'health', value: c.to });
    else if (c.kind === 'progress') edits.push({ kind: 'set', field: 'progress', value: Number(c.to) });
    else if (c.kind === 'risk') edits.push({ kind: 'add', list: 'risks', item: { what: c.what, level: c.to } });
    else if (p.updates.some((u) => u.from === at.from)) edits.push({ kind: 'change', list: 'updates', index: p.updates.findIndex((u) => u.from === at.from), item: { what: c.to } });
    else edits.push({ kind: 'add', list: 'updates', item: { what: c.to, from: at.from, date: dateOf(at.date).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }).replace('Sept', 'Sep') } });
  }
  return { edits, elsewhere, gone };
}

const cap = (s: string) => s.charAt(0).toLocaleUpperCase('en-AU') + s.slice(1);
/** A day in full, for something read on another day: "Thursday 17 December". */
export const dayInFull = (iso: string): string => dateOf(iso).toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' }).replace(/,/g, '');
const dayInShort = (iso: string): string => dateOf(iso).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/,/g, '');

/** A change said in a few words, for the project's history. */
export function changeWords(c: JobChange): string {
  switch (c.kind) {
    case 'done': return `“${c.what}” done`;
    case 'day': case 'date': return `“${c.what}” ${c.from ? 'moved to' : 'set for'} ${dayInShort(c.to)}`;
    case 'health': return cap(c.to);
    case 'progress': return `${c.to}% done`;
    case 'risk': return 'a new risk';
    case 'update': return 'an update';
  }
}
const joined = (list: readonly string[]) => (list.length < 2 ? (list[0] ?? '') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`);
const count = (n: number, thing: string) => `${n} ${thing}${n === 1 ? '' : 's'}`;
/** All of them, for the one line in the project's history. */
export const jobWords = (title: string, changes: readonly JobChange[]): string => `From ${title}: ${joined(changes.map(changeWords))}.`;
/** What one Keep will do, or did. `typed`: the notes, their tasks and decisions are the person's own, so only what is
 *  worked out from them is kept. */
export function keepWords({ tasks, decisions, changes, project, letter, typed }: { tasks: number; decisions: number; changes: number; project?: string | null; letter?: boolean; typed?: boolean }): string {
  const mine = [...(changes && project ? [`${count(changes, 'change')} to ${project}`] : []), ...(letter ? ['an email'] : [])];
  if (typed && mine.length) return joined(mine);
  return joined(['the notes', ...(tasks ? [count(tasks, 'task')] : []), ...(decisions ? [count(decisions, 'decision')] : []), ...mine]);
}

// ── The email ────────────────────────────────────────────────────────────────────────────────────────────────────────

const first = (name: string) => name.trim().split(/\s+/)[0];
/** What people are called in the email: first names, unless two of them share one. */
function called(names: readonly string[]): Map<string, string> {
  const n = new Map<string, number>();
  for (const x of names) n.set(first(x).toLowerCase(), (n.get(first(x).toLowerCase()) ?? 0) + 1);
  return new Map(names.map((x) => [x, n.get(first(x).toLowerCase())! > 1 ? x : first(x)]));
}
export const samePerson = (a: string, b: string) => {
  const [x, y] = [a, b].map((s) => s.trim().toLowerCase());
  return x === y || (first(x) === first(y) && (!x.includes(' ') || !y.includes(' ')));
};
const sentence = (s: string) => cap(plainText(s).trim());
const OWN_NAME = /^(?:(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day|January|February|March|April|May|June|July|August|September|October|November|December|Christmas|Boxing|New Year|Easter|Good Friday|Anzac|Australia|Waitangi|Matariki|King)\b/;
/** When a task is wanted, as a line goes on: "this afternoon", "by Christmas Eve", "by lunch". */
const byWhen = (words: string) => {
  const w = whenInLine(words);
  return /^\p{Lu}/u.test(w) ? `by ${OWN_NAME.test(w) ? w : w.charAt(0).toLowerCase() + w.slice(1)}` : w;
};

/** The follow-up email: the assistant's opening over the note's own decisions, tasks and questions, by person. Nothing in
 *  its lists is the assistant's: a line changed or rubbed out in the note is changed or gone here. */
export function letterFor({ rec, opening, me, today }: { rec: Pick<MeetingRec, 'title' | 'date' | 'dated' | 'people' | 'decisions' | 'actions' | 'questions'>; opening: string; me?: string | null; today: string }): { subject: string; text: string; to: string[] } {
  const title = rec.title.replace(/^\d{4}-\d{2}-\d{2}\s*/, '') || rec.title;
  const to = rec.people.filter((p) => !me || !samePerson(p, me));
  const open = rec.actions.filter((a) => !a.done);
  const asked = rec.questions.filter((q) => !q.answered);
  const names = called([...new Set([...to, ...open.flatMap((a) => (a.who ? [a.who] : []))])]);
  const out: string[] = [to.length > 6 ? 'Hi everyone,' : to.length ? `Hi ${joined(to.map((p) => names.get(p)!))},` : 'Hi,', ''];
  const when = !rec.dated ? '' : rec.date === today ? ' today' : ` on ${dayInFull(rec.date)}`;
  out.push(opening || `Thanks for your time${when}. Here is where ${title} landed.`, '');
  if (rec.decisions.length) out.push('What we decided', ...rec.decisions.map((d) => `- ${sentence(splitStood(d.text).words)}`), '');
  if (open.length) {
    out.push('Who is doing what');
    const by = new Map<string, typeof open>();
    for (const a of open) {
      const who = a.who && me && samePerson(a.who, me) ? me : (a.who ?? '');
      by.set(who, [...(by.get(who) ?? []), a]);
    }
    // Everyone else first, then the person writing, then what nobody has yet.
    const order = [...by.keys()].sort((a, b) => Number(!a) - Number(!b) || Number(a === me) - Number(b === me));
    for (const who of order) {
      out.push('', !who ? 'Needs a name' : who === me ? 'Me' : (names.get(who) ?? who));
      for (const a of by.get(who)!) out.push(`- ${sentence(a.what)}${a.due ? `, by ${dayInFull(a.due)}` : a.whenWords && !a.what.toLowerCase().includes(a.whenWords.trim().toLowerCase()) ? `, ${byWhen(a.whenWords)}` : ''}`);
    }
    out.push('');
  }
  if (asked.length) out.push('Still open', ...asked.map((q) => `- ${sentence(q.what)}${q.owner && !samePerson(q.owner, me ?? '') ? ` (${names.get(q.owner) ?? q.owner})` : ''}`), '');
  if (rec.decisions.length || open.length) out.push('If I have any of this wrong, tell me and I will fix it.', '');
  if (me) out.push(first(me));
  return { subject: `${title}: ${rec.decisions.length ? 'what we agreed' : open.length ? 'who is doing what' : 'my notes'}`, text: out.join('\n').trimEnd(), to };
}
