// How a follow-up email opens. It is asked for by itself, once everything else is settled, and shown only what came of
// the meeting: what is finished, the new days worked out in full, what was decided and who has what. Never the talk
// itself, where "start it on the twenty-fifth, give it a fortnight" reads two ways. Every day and figure in what comes
// back is looked for in that, and a sentence that gets one wrong is left out. Pure: no files, no window.

import { dateOf } from './hub';
import { dayInFull, inStep, notFinished, openingOf, pastOf, samePerson, sentencesIn, soundSentences, telling, withoutParts, type JobChange } from './meeting-job';
import { wholeSentences } from './meeting-notes';
import { plainText } from './plain-text';
import type { MeetingRec } from './work-meetings';

export const MEETING_OPENING_SYSTEM = `You write the first lines of a follow-up email after a meeting, for Ironleaf, a notes app. You are given what came of the meeting, already checked. The greeting is above your words, and the full list of what was decided and who is doing what is under them.

Write two or three short sentences, under 60 words in all, as the person sending it, to the people who were there:
- First a few words of thanks that fit this meeting.
- Then what matters most to them: what is finished, what has a new day and which day that is, and whatever is in trouble. When there is none of that, the main thing that was decided. Choose the two or three that matter and leave the rest.

Rules:
- Say only what you are given, and stop there. Never add a reason, a detail or an opinion, never say how much something matters or what ought to happen next, and never tie two things together unless they are tied together here.
- Write a day the way it is given ("Monday 21 December"), never another way ("the Monday after", "next week", "a fortnight later"). One given without its month or weekday ("the eighteenth") stays without.
- When it isn't said whose something is, or who does it, leave that out ("your brother", "has offered to").
- Only what is under "Finished" is finished. What is "to be" done is still to come.
- Talk to them as "we" and "you", and never by name: the greeting has done that. Never tell it as a story about the people there ("the team caught up").
- Plain, warm Australian English in whole sentences. No greeting, no sign-off, no list, no exclamation marks, and nothing about what is above or below.

Reply with JSON only, no other text: {"opening":"…"}`;

export interface OpeningFacts {
  /** What the assistant is shown. */
  words: string;
  /** What isn't finished, in its own words: nothing may say it is. */
  open: string[];
  /** What is: nothing may say it is still to come. */
  done: string[];
  health?: string;
  /** The meeting was on the day this is written. */
  today: boolean;
  /** When it was, the way a person says it: "today", "on Thursday". */
  when: string;
}

/** The line with the meeting's own name and day, which say nothing of when anything is due. */
const CALLED = 'The meeting was called: ';
const list = (title: string, lines: readonly string[]) => (lines.length ? [`${title}:\n${lines.map((l) => `- ${l}`).join('\n')}`] : []);
const plain = (s: string) => plainText(s).replace(/\s+/g, ' ').trim();
/** A task by its name, without what somebody put after it in brackets for themselves. */
const named = (c: JobChange) => plain(c.what).replace(/\s*\([^)]{16,}\)/g, '');

/** What came of the meeting, for the email's opening: the note's own decisions and tasks, and the changes in pencil. */
export function openingFacts({ rec, changes, project, me, today }: { rec: Pick<MeetingRec, 'title' | 'date' | 'dated' | 'people' | 'decisions' | 'actions' | 'questions' | 'summary'>; changes: readonly JobChange[]; project?: { name: string } | null; me?: string | null; today: string }): OpeningFacts {
  const on = changes.filter((c) => c.on);
  const of = (...kinds: JobChange['kind'][]) => on.filter((c) => kinds.includes(c.kind));
  const people = rec.people.filter((p) => !me || !samePerson(p, me));
  const to = people.length;
  // "Coffee with Ines", to Ines, was coffee.
  const names = people.flatMap((p) => [p, p.split(' ')[0]]).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const title = names.length ? plain(rec.title).replace(new RegExp(`\\s+with (?:(?:${names.join('|')})(?:,? and |, )?)+$`, 'u'), '') : plain(rec.title);
  const open = rec.actions.filter((a) => !a.done);
  const moved = of('day', 'date');
  const health = of('health')[0];
  const progress = of('progress')[0];
  const settled = on.some((c) => c.kind !== 'update') || rec.decisions.length > 0;
  const ago = rec.dated ? Math.round((dateOf(today).getTime() - dateOf(rec.date).getTime()) / 86_400_000) : NaN;
  const when = ago === 0 ? 'today' : ago > 0 && ago < 7 ? `on ${dayInFull(rec.date).split(' ')[0]}` : rec.dated ? `on ${dayInFull(rec.date)}` : '';
  const words = [
    `Goes to: ${to === 1 ? 'one person' : to === 2 ? 'two people' : 'everybody who was there'}`,
    `${CALLED}“${title}”${when ? `, held ${when}` : ''}`,
    ...(project ? [`The project: ${project.name}`] : []),
    ...list('Finished', of('done').map(named)),
    ...list('New days', moved.map((c) => `${named(c)}: ${c.from ? 'now ' : ''}${dayInFull(c.to)}`)),
    ...(health ? [`How the project is going: ${health.to}${health.why ? `. ${plain(health.why)}` : ''}`] : []),
    ...(progress ? [`How far along it is: ${progress.to} per cent`] : []),
    ...list('In trouble', of('risk').map((c) => plain(c.what))),
    // One told by how far off it is ("the Friday after") is under New days already, worked out.
    ...list('Decided', rec.decisions.map((d) => plain(d.text)).filter((d) => !moved.length || !new RegExp(LOOSE, 'i').test(d)).slice(0, 12)),
    // The jobs are listed under it: they are shown only when there is nothing else to say.
    ...(settled ? [] : [...list('Still to do', open.slice(0, 12).map((a) => `${plain(a.what)}${a.due ? `, by ${dayInFull(a.due)}` : ''}`)), `What it was about: ${wholeSentences(plain(rec.summary), 600)}`]),
  ].join('\n');
  return { words, open: [...open.map((a) => plain(a.what)), ...moved.map((c) => plain(c.what))], done: of('done').map(named), ...(health ? { health: health.to } : {}), today: ago === 0, when };
}

const MONTHS = 'January|February|March|April|May|June|July|August|September|October|November|December';
const WEEKDAYS = 'Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday';
const DATE = new RegExp(`(?:\\b(${WEEKDAYS}),? (?:the )?)?\\b(\\d{1,2})(?:st|nd|rd|th)?(?: of)? (${MONTHS})\\b`, 'g');
/** Days told by how far off they are, which only the talk could say what from. */
const LOOSE = new RegExp(`\\b(?:(?:${WEEKDAYS}|week|month|day) after|after the \\d+|(?:next|following|coming|last|this) (?:week|month|year|${WEEKDAYS})|fortnight|(?:a|one|two|three|four|five|six|\\d+|few|couple of) (?:weeks?|months?|days?)|tomorrow|yesterday)\\b`, 'gi');
const WHOSE = /\b(?:your|my) (\p{L}+)/giu;
const STANDS = /\b(?:on|off) track\b|\bat risk\b/gi;
const NOW = /\b(?:today|tonight|this (?:morning|afternoon|evening))\b/gi;
/** "Greta and Tane caught up over tea": the meeting told as a story to the people who were at it. */
const TOLD = /^(?:the (?:team|group|meeting)|(?:\p{Lu}[\p{L}’'-]+(?:,? and |, | )?)+) (?:caught|met|discussed|talked|spoke|got together|went (?:through|over)|sat down|came together|covered|looked at)\b/u;

/** Whether every day in a sentence is one it was given, on its right weekday, and what it says of whose a thing is. */
function daysRight(s: string, f: OpeningFacts): boolean {
  // "Signs Monday" is a meeting, and no day the signs are due.
  const shown = /^(?:many )?thank/i.test(s) ? f.words : f.words.split('\n').filter((l) => !l.startsWith(CALLED)).join('\n');
  const has = (re: RegExp, ok: (m: RegExpMatchArray) => boolean) => [...s.matchAll(re)].every(ok);
  const low = shown.toLowerCase();
  return (
    has(DATE, (m) => new RegExp(`${m[1] ? `(?:${m[1]} ` : '(?:'}|(?<!day ))\\b${Number(m[2])}(?:st|nd|rd|th)?(?: of)? ${m[3]}\\b`).test(shown)) &&
    has(new RegExp(`\\b(?:${WEEKDAYS}|${MONTHS})\\b`, 'g'), (m) => shown.includes(m[0])) &&
    has(LOOSE, (m) => low.includes(m[0].toLowerCase())) &&
    has(NOW, (m) => f.today || low.includes(m[0].toLowerCase())) &&
    // Whose it is, and how it all stands, only as given: "a brother" is nobody's yet.
    has(WHOSE, (m) => low.includes(m[0].toLowerCase()) || !new RegExp(`\\b${m[1]}\\b`, 'i').test(shown)) &&
    has(STANDS, (m) => low.includes(m[0].toLowerCase()))
  );
}

/** The opening as it can stand: only days and figures it was given, nothing called finished that isn't, and said to the
 *  people who were there. Empty when nothing is left, and the email opens in the app's own words. */
export function readOpening(reply: unknown, f: OpeningFacts): string {
  const said = reply && typeof reply === 'object' && !Array.isArray(reply) ? (reply as Record<string, unknown>).opening : undefined;
  if (typeof said !== 'string') return '';
  const words = wholeSentences(said.replace(/[\x00-\x1f\x7f]/g, ' ').replace(/\[\[|\]\]/g, '').replace(/\s+/g, ' ').trim(), 520);
  const right = sentencesIn(soundSentences(words, f.words)).filter((s) => daysRight(s, f) && !TOLD.test(s) && !saysOver(s, f.open)).join(' ');
  // "The printers are in and will be tested", when testing them is what was finished.
  const about = f.done.map(telling).filter((w) => w.length);
  const toCome = (part: string) => { const has = new Set(telling(part)); return /\b(?:will|to) be \w+/i.test(part) && about.some((w) => { const n = w.filter((x) => has.has(x)).length; return n * 2 >= w.length || n > 2; }); };
  const left = openingOf(withoutParts(notFinished(inStep(right, f.health), f.open), toCome));
  // Its thanks got the day wrong, say: the app's own go first.
  return !left || /^(?:many )?thank/i.test(left) ? left : `Thanks for your time${f.when ? ` ${f.when}` : ''}. ${left}`;
}

/** "The offer has been accepted", when accepting it is a job still to do. */
const saysOver = (s: string, open: readonly string[]): boolean => {
  const low = s.toLowerCase();
  const has = new Set(telling(s));
  return open.some((t) => {
    const past = pastOf((t.trim().split(/\s+/)[0] ?? '').toLowerCase());
    const about = telling(t.trim().replace(/^\S+\s+/, ''));
    return past.length > 3 && new RegExp(`(?<!to be |not |not been )\\b${past.replace(/[^a-z]/g, '')}\\b`).test(low) && about.length > 0 && about.filter((x) => has.has(x)).length * 2 >= about.length;
  });
};

/** The opening once the person has left something out of what is kept: the sentence about it goes too. */
export function openingWithout(opening: string, off: readonly JobChange[]): string {
  const about = off.filter((c) => c.what).map((c) => telling(c.what)).filter((w) => w.length);
  const gone = [...(off.some((c) => c.kind === 'health') ? [/\b(?:on|off) track\b|\bat risk\b/i] : []), ...(off.some((c) => c.kind === 'progress') ? [/\bper cent\b|%/i] : [])];
  if (!about.length && !gone.length) return opening;
  return sentencesIn(opening).filter((s) => !gone.some((re) => re.test(s))).filter((s) => { const has = new Set(telling(s)); return !about.some((w) => w.filter((x) => has.has(x)).length * 2 > w.length); }).join(' ');
}
