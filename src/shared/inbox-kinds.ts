// What a thing waiting in the Inbox is, whom or what it came from, and when: read from its words, its note's
// properties and its file. The Inbox counts them, draws them and says them by this.

import { senderAddress, senderName } from './email-file';
import { isEmailProps } from './email-note';
import { isoOf } from './hub';
import { folderNoteName, inboxLines, itemStep, plainWords, type InboxItem } from './inbox';
import { plainText } from './plain-text';
import { parseTaskLine, setTaskRest, taskEditableRest } from './tasks';

export type CaughtKind = 'task' | 'words' | 'note' | 'picture' | 'voice' | 'email' | 'page' | 'pdf' | 'file';

export interface Caught {
  kind: CaughtKind;
  /** What to call it: its first line, or its title. */
  name: string;
  /** What else it says. */
  more: string;
  /** "From your phone", "From Nell Carter"; '' when nothing says. */
  from: string;
  /** When: the day (YYYY-MM-DD) and the time ("09:41"), as far as each is known. */
  day?: string;
  time?: string;
  /** The day a task says it is for. */
  due?: string;
  /** What it carries, as written. */
  pictures: string[];
  sounds: string[];
  files: string[];
}

/** The kinds as they are counted, a few of them together. */
export const CAUGHT_GROUPS: readonly { id: string; of: readonly CaughtKind[]; one: string; many: string }[] = [
  { id: 'written', of: ['task', 'words', 'note'], one: 'written', many: 'written' },
  { id: 'pictures', of: ['picture'], one: 'picture', many: 'pictures' },
  { id: 'spoken', of: ['voice'], one: 'voice note', many: 'voice notes' },
  { id: 'mail', of: ['email'], one: 'email', many: 'emails' },
  { id: 'files', of: ['page', 'pdf', 'file'], one: 'page or file', many: 'pages and files' },
];

const PICTURE = /\.(png|jpe?g|gif|webp|bmp|avif|svg)$/i;
const SOUND = /\.(webm|weba|m4a|mp3|wav|ogg|opus|aac|flac)$/i;
const PHONE = /(^|\/)phone photo \d{4}-\d{2}-\d{2}[^/]*$/i;

function stamped(stamp = ''): Pick<Caught, 'day' | 'time'> {
  const [, day, time] = /^(?:(.+) )?(\d{1,2}:\d{2})$/.exec(stamp.trim()) ?? [];
  const at = day ? new Date(day) : null;
  return { ...(at && !Number.isNaN(at.getTime()) && { day: isoOf(at) }), ...(time && { time: time.padStart(5, '0') }) };
}
const timeOf = (ms: number): string => new Date(ms).toTimeString().slice(0, 5);

/** What a note says, as it reads, after its name and whom it is from. */
export function saysOf(item: Pick<InboxItem, 'text'>, { name, from }: Pick<Caught, 'name' | 'from'>): string {
  const lines = item.text.replace(/<!--[\s\S]*?(-->|$)/g, '').split(/\r?\n/).map((l) => (/^#{1,6}\s/.test(l) ? '' : plainText(l)));
  const words = lines.slice(lines.findIndex((l) => l && l !== from)).join('\n').trim();
  return (words.startsWith(name) ? words.slice(name.length) : words === from ? '' : words).trim().replace(/\n{3,}/g, '\n\n').slice(0, 600);
}

/** `props` are the note's own, `mtime` when its file (or the file itself) was written. */
export function caughtAs(item: InboxItem, props: Record<string, unknown> = {}, mtime?: number): Caught {
  const [pictures, sounds] = [item.embeds.filter((e) => PICTURE.test(e)), item.embeds.filter((e) => SOUND.test(e))];
  const files = item.embeds.filter((e) => !PICTURE.test(e) && !SOUND.test(e) && !(item.kind === 'file' && e === item.path));
  const carries = { pictures, sounds, files };
  const written = mtime ? { day: isoOf(mtime), time: timeOf(mtime) } : {};
  if (item.kind === 'line') {
    const [first, ...rest] = item.text.split('\n');
    const task = item.task ? parseTaskLine(`- ${first}`) : null;
    // A picture alone is caught with only its time in front of it.
    const name = plainWords(`${task?.words || first} `);
    return {
      kind: pictures.length ? 'picture' : sounds.length ? 'voice' : files.some((f) => /\.pdf$/i.test(f)) && !name ? 'pdf' : item.task ? 'task' : 'words',
      name: name || (pictures.length ? 'A picture' : sounds.length ? 'A recording' : item.words),
      more: plainWords(rest.join(' ')),
      from: pictures.some((p) => PHONE.test(p)) && !/from your phone/i.test(name) ? 'From your phone' : '',
      ...stamped(item.stamp ?? (name ? '' : first)),
      ...(task?.due && { due: task.due }),
      ...carries,
    };
  }
  if (item.kind === 'file') return { kind: pictures.length ? 'picture' : sounds.length ? 'voice' : /\.pdf$/i.test(item.path) ? 'pdf' : 'file', name: item.words, more: '', from: '', ...written, ...carries };
  const { name, more = '' } = folderNoteName(item.words);
  if (isEmailProps(props)) {
    const who = senderName(String(props.email_from ?? '')) || senderAddress(String(props.email_from ?? ''));
    const from = who ? `From ${who}` : '';
    // Its first line only says who it is from.
    return { kind: 'email', name, more: /^From /.test(more) ? saysOf(item, { name, from }).replace(/\s+/g, ' ').slice(0, 160) : more, from, ...written, ...carries };
  }
  const site = typeof props.source === 'string' && /^https?:/i.test(props.source) ? String(props.site || new URL(props.source).hostname).replace(/^www\./, '') : '';
  const [, day, time] = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/.exec(String(props.clipped ?? props.captured ?? '')) ?? [];
  return { kind: site ? 'page' : 'note', name, more, from: site ? `From ${site}` : '', ...(day ? { day, time } : written), ...carries };
}

/** Oldest first. A line that doesn't say its day was caught after the one above it. */
export function inOrder<T extends Pick<InboxItem, 'id' | 'kind'>>(items: readonly T[], as: Record<string, Pick<Caught, 'day' | 'time'>>): T[] {
  let above = '';
  const at = new Map(items.map((i) => {
    const { day, time = '' } = as[i.id];
    const when = day ? `${day} ${time}` : i.kind === 'line' ? above : '';
    if (i.kind === 'line') above = when;
    return [i.id, when];
  }));
  return items.toSorted((a, b) => at.get(a.id)!.localeCompare(at.get(b.id)!));
}

/** A line's words as they are written, to be changed: without its time, its box and the day it is due. */
export const wordsOfLine = (item: Pick<InboxItem, 'text' | 'task'>): string => (item.task ? taskEditableRest(`- ${item.text.split('\n')[0]}`) ?? '' : itemStep({ text: `${item.text.split('\n')[0]} ` }));

/** The Inbox note with those words changed. Its time, its box, its day and what hangs under it stay. Null when the line
 *  isn't there any more. */
export function reworded(content: string, item: Pick<InboxItem, 'id' | 'text' | 'task'>, words: string): string | null {
  const at = inboxLines(content).find((x) => x.id === item.id)?.from;
  if (at === undefined || !words.trim()) return null;
  const lines = content.split(/\r?\n/);
  const [line, was] = [lines[at], wordsOfLine(item)];
  const from = was ? line.lastIndexOf(was) : -1;
  lines[at] = item.task ? setTaskRest(line, words) : from < 0 ? `${line.trimEnd()} ${words.trim()}` : line.slice(0, from) + words.trim() + line.slice(from + was.length);
  return lines.join(content.includes('\r\n') ? '\r\n' : '\n');
}
