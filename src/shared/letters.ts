// SPDX-License-Identifier: AGPL-3.0-or-later
// Short messages written from what the notes already say, for a person to read, change and send themselves. Plain, and no
// longer than they need to be. Pure.

export interface Letter {
  who: string;
  /** Everybody it goes to, when that is more than one. */
  all?: string[];
  subject: string;
  words: string;
}
export const firstName = (who: string): string => who.trim().split(/\s+/)[0] || 'there';
const list = (of: readonly string[]): string => (of.length < 2 ? of.join('') : `${of.slice(0, -1).join(', ')} and ${of.at(-1)}`);
/** A thing to do as it reads in the middle of a sentence: "Send Dana the price." is “Send Dana the price”. */
export const quoted = (words: string): string => `“${words.trim().replace(/[.\s]+$/, '')}”`;

/** A meeting that will begin late, and the things that moved to another day, in one message. `day` says a day as words. */
export function slippedLetter({ who, meeting, jobs, clock }: { who: string; meeting?: { name: string; from: number; late: number }; jobs: readonly { words: string; day: string }[]; clock(min: number): string }): Letter {
  const said: string[] = [];
  if (meeting) said.push(`I’m running about ${meeting.late} minutes late, so ${quoted(meeting.name)} will start closer to ${clock(meeting.from + meeting.late)} than ${clock(meeting.from)}. Sorry to keep you waiting.`);
  if (jobs.length) {
    const days = [...new Set(jobs.map((j) => j.day))];
    const what = days.map((d) => `${list(jobs.filter((j) => j.day === d).map((j) => quoted(j.words)))} will now be ${d}`).join(', and ');
    said.push(`${meeting ? 'Today has run over, so' : 'Today got away from me, so'} ${what}${meeting ? '.' : '. Tell me if that’s a problem and I’ll find another way.'}`);
  }
  return { who, subject: meeting ? `Running late for ${meeting.name}` : jobs.length === 1 ? jobs[0].words.replace(/[.\s]+$/, '') : 'A change of day', words: `Hi ${firstName(who)},\n\n${said.join('\n\n')}` };
}

/** "Send Dana the drawings" as it is said to Dana: "send you the drawings". */
export function toThem(words: string, who: string | null): string {
  const first = who ? firstName(who) : '';
  const said = first ? words.replaceAll(`${first}’s`, 'your').replace(new RegExp(`(?<![\\p{L}])${(who ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}])|(?<![\\p{L}])${first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}])`, 'gu'), 'you') : words;
  const bare = said.trim().replace(/[.\s]+$/, '');
  // A name or a short form at the front keeps its capital: "PAT test", "Ola's keys".
  return /^\p{Lu}[\p{Ll}]*(?:\s|$)/u.test(bare) ? bare.charAt(0).toLocaleLowerCase('en-AU') + bare.slice(1) : bare;
}

/** Something that won't make its day, said while there is still time to do something about it. Days come as they are said. */
export function lateLetter({ who, words, due, lands }: { who: string; words: string; due: string; lands: string | null }): Letter {
  const what = toThem(words, who);
  return {
    who,
    subject: words.replace(/[.\s]+$/, ''),
    words: `Hi ${firstName(who)},\n\nI was going to ${what} by ${due.replace(/^on /, '')}. With what’s ahead of it that won’t happen, and I’d rather say so now than on the day. ${lands ? `I’ll have it done ${lands}.` : 'I’ll tell you as soon as I have a day for it.'}\n\nIf ${due.replace(/^on /, '')} has to hold, tell me and I’ll move something else.\n`,
  };
}

/** Asking somebody with room to take something on. `from` is who has it now; '' is you. */
export function askLetter({ who, from, words, due, project }: { who: string; from: string; words: string; due: string; project: string }): Letter {
  return {
    who,
    subject: words.replace(/[.\s]+$/, ''),
    words: `Hi ${firstName(who)},\n\n${from ? `${firstName(from)} has` : 'I have'} more on ${project} than will fit in the next few weeks. Could you take ${quoted(words)}? It’s due ${due}.\n\nIf now isn’t a good time, say so and I’ll find another way.\n`,
  };
}

/** Something said and not done yet: when it will be, said before anybody has to ask. Days come as they are said, "on Friday". */
export function owedLetter({ who, words, said, by, will }: { who: string; words: string; said: string; by: string | null; will: string | null }): Letter {
  const what = toThem(words, who);
  return {
    who,
    subject: words.replace(/[.\s]+$/, ''),
    words: `Hi ${firstName(who)},\n\nI said ${said} that I’d ${what}${by ? ` ${by}` : ''}. It isn’t done yet, and I haven’t forgotten. ${will ? `I’ll have it done ${will}.` : 'I’ll tell you as soon as it is.'}\n\nTell me if that’s too late.`,
  };
}
