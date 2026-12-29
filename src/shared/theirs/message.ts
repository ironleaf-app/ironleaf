// SPDX-License-Identifier: AGPL-3.0-or-later
// A message kept until a better moment, as a note: whom it is to and what about in its details, a task with a reminder at
// the top, and the words as they were written. Plain Markdown, so nothing is lost if this is never opened again. Pure.

import { changeProps, frontMatterRange, readProps } from '../frontmatter';
import { firstName, type Letter } from '../letters';
import { frontOf } from '../page-back';
import { cleanFileName } from '../paths';
import { moveReminder, parseReminderLine, reminderLine, setTicked } from '../reminders';

const says = (who: string): string => `Send this to ${firstName(who)}`;

export function keptMessage(l: Letter, at: number): { name: string; text: string } {
  const about = l.subject.trim();
  const text = changeProps('', (doc) => {
    doc.set('message_to', l.who);
    if (about) doc.set('subject', about);
  });
  return { name: cleanFileName(`Message to ${l.who}`, 'Message'), text: `${text.trimEnd()}\n\n${reminderLine(says(l.who), at)}\n\n${l.words.trim()}\n` };
}

export interface KeptMessage extends Letter {
  /** When it was to be sent, and whether it is ticked off. */
  due: number | null;
  done: boolean;
}
/** The reminder it was kept with: the first in the note. */
const taskAt = (lines: readonly string[]): number => lines.findIndex((l) => parseReminderLine(l) !== null);

/** The message a note keeps; null when it is any other note. */
export function messageOf(text: string): KeptMessage | null {
  if (!/^---\r?\n[\s\S]*?^message_to:/m.test(text)) return null;
  const props = readProps(text);
  const who = typeof props.message_to === 'string' ? props.message_to.replace(/^\[\[(?:[^\]|]+\|)?([^\]]+)\]\]$/, '$1').trim() : '';
  if (!who) return null;
  const front = frontOf(text);
  const lines = front.slice(frontMatterRange(front)?.to ?? 0).split(/\r?\n/);
  const at = taskAt(lines);
  const task = at < 0 ? null : parseReminderLine(lines[at]);
  if (at >= 0) lines.splice(at, 1);
  return { who, subject: typeof props.subject === 'string' ? props.subject : '', words: lines.join('\n').trim(), due: task?.due ?? null, done: !!task?.done };
}

/** The same note, for another time, with the words as they are now. */
export function keptAgain(text: string, l: Letter, at: number): string {
  const front = frontOf(text);
  const to = frontMatterRange(front)?.to ?? 0;
  const lines = front.slice(to).split(/\r?\n/);
  const i = taskAt(lines);
  const task = i < 0 ? reminderLine(says(l.who), at) : setTicked(moveReminder(lines[i], at), false);
  const next = `${front.slice(0, to).trimEnd()}\n\n${task}\n\n${l.words.trim()}\n`;
  return l.subject.trim() ? changeProps(next, (doc) => doc.set('subject', l.subject.trim())) : next;
}
/** It went: its task ticked. Null when there is none left to tick. */
export function messageSent(text: string): string | null {
  const lines = text.split('\n');
  const i = taskAt(lines);
  if (i < 0 || parseReminderLine(lines[i])!.done) return null;
  lines[i] = setTicked(lines[i], true);
  return lines.join('\n');
}
