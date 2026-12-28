// What has changed in a note since it was put down, in words, each with the line it is on now: tasks ticked, added, moved
// or late, then the parts that were rewritten and how often. Only what the words themselves show. Pure.

import { isBoxDone } from './finished';
import { taskDue } from './hub';
import { itemParts } from './layouts';
import { TASK_LINE, trackFence, type Fence } from './markdown';
import { plainText } from './plain-text';
import { dayName } from './trial';
import { readDay } from './timeline';
import { taskWords } from './put-down-next';
import { authorWords, type VersionAuthor } from './versions';
import { joinNames } from './words';

export interface News {
  words: string;
  tone?: 'late' | 'gone';
  path?: string;
  /** Its line in the note now, from 0. */
  line?: number;
}
/** How a note stands now against its print. */
export interface Since {
  /** Where it is now: another path when it was moved, null when it is gone. */
  path: string | null;
  news: News[];
}
/** A copy of the note kept on the way, oldest first, and whose it was. */
export interface Between { text: string; by?: VersionAuthor }

const MOST_NEWS = 6;
interface Box { line: number; done: boolean; words: string; who: string; due: string | null }
interface Part { name: string; line: number; body: string }

/** A note's boxes and its parts by their headings, read in one pass. */
function read(text: string, ref: Date): { boxes: Box[]; parts: Part[] } {
  const lines = text.split(/\r?\n/);
  const boxes: Box[] = [];
  const parts: { name: string; line: number; body: string[] }[] = [{ name: '', line: 0, body: [] }];
  let fence: Fence | null = null;
  let i = 0;
  if (lines[0]?.trim() === '---') {
    const end = lines.findIndex((l, n) => n > 0 && /^(---|\.\.\.)\s*$/.test(l));
    if (end > 0) (parts.push({ name: 'Its properties', line: 0, body: lines.slice(1, end).filter((l) => !/^(updated|modified|last_?edited)\s*:/i.test(l)) }, { name: '', line: end + 1, body: [] }), (i = end + 1));
  }
  for (; i < lines.length; i++) {
    const l = lines[i];
    const st = trackFence(l, fence);
    fence = st.fence;
    const head = st.skip ? null : /^(#{1,6})\s+(.*)$/.exec(l.slice(0, 400));
    const name = head ? plainText(head[2]).slice(0, 80) : '';
    if (head && name) {
      parts.push({ name, line: i, body: [] });
      continue;
    }
    const m = st.skip ? null : TASK_LINE.exec(l);
    // A box is told by itself, so a part that only had one ticked is not told as rewritten too.
    if (m && m[4].trim()) boxes.push({ line: i, done: isBoxDone(m[2]), words: taskWords(m[4]).slice(0, 200), who: plainText(itemParts(m[4]).who).slice(0, 60), due: taskDue(m[4], ref).due });
    else if (l.trim()) parts.at(-1)!.body.push(l.trimEnd());
  }
  return { boxes, parts: parts.map((p) => ({ ...p, body: p.body.join('\n') })) };
}

const keyed = <T extends { words?: string; name?: string }>(of: readonly T[]): Map<string, T> => {
  const seen = new Map<string, number>();
  return new Map(of.map((x) => ((k) => ((n) => (seen.set(k, n), [n > 1 ? `${k}#${n}` : k, x] as const))((seen.get(k) ?? 0) + 1))((x.words ?? x.name ?? '').toLowerCase())));
};
const times = (n: number) => (n < 2 ? '' : n === 2 ? ' twice' : ` ${n} times`);
const say = (iso: string | null, today: number) => (iso ? dayName(readDay(iso)!, today) : 'no day');

/** `at`: the day it was put down. `between`: the copies kept since, so how often and by whom can be said. */
export function newsOf({ was, now, between = [], at, today, title, path }: { was: string; now: string; between?: readonly Between[]; at: string; today: string; title: string; path: string }): News[] {
  if (was === now) return lateNow(read(now, new Date(`${today}T12:00:00`)).boxes, at, today, path);
  const ref = new Date(`${today}T12:00:00`);
  const day = readDay(today)!;
  const [a, b] = [read(was, ref), read(now, ref)];
  const [before, after] = [keyed(a.boxes), keyed(b.boxes)];
  const out: News[] = [];
  const add = (words: string, line?: number, tone?: News['tone']) => out.push({ words, path, ...(line === undefined ? {} : { line }), ...(tone ? { tone } : {}) });
  const fresh = [...after].filter(([k, t]) => !before.has(k) && !t.done).map(([, t]) => t);
  const gone = [...before].filter(([k, t]) => !after.has(k) && !t.done).map(([, t]) => t);
  for (const [k, t] of after) {
    const old = before.get(k);
    const whose = t.who ? ` (${t.who})` : '';
    if (old && !old.done && t.done) add(`‘${t.words}’ was ticked${whose}.`, t.line);
    else if (old?.done && !t.done) add(`‘${t.words}’ is open again${whose}.`, t.line);
    else if (old && !t.done && old.due !== t.due) add(`‘${t.words}’ moved from ${say(old.due, day)} to ${say(t.due, day)}.`, t.line);
  }
  if (fresh.length) add(fresh.length === 1 ? `‘${fresh[0].words}’ is a new task.` : `${fresh.length} new tasks, the first ‘${fresh[0].words}’.`, fresh[0].line);
  if (gone.length) add(gone.length === 1 ? `‘${gone[0].words}’ is no longer there.` : `${gone.length} tasks are no longer there, the first ‘${gone[0].words}’.`);
  out.push(...lateNow(b.boxes, at, today, path));
  const [had, has] = [keyed(a.parts), keyed(b.parts)];
  const steps = [...between.map((x) => ({ parts: keyed(read(x.text, ref).parts), by: x.by })), { parts: has, by: undefined }];
  for (const [k, p] of has) {
    const old = had.get(k);
    if (old?.body === p.body) continue;
    const name = p.name || `The top of ‘${title}’`;
    if (!old) {
      if (p.body || p.name) add(`‘${name}’ is new.`, p.line);
      continue;
    }
    let last = old.body;
    let n = 0;
    const who = new Set<string>();
    for (const s of steps) {
      const body = s.parts.get(k)?.body ?? '';
      if (body === last) continue;
      last = body;
      n++;
      if (s.by && s.by !== 'you') who.add(authorWords(s.by));
    }
    const nice = name === 'Its properties' || !p.name ? name : `‘${name}’`;
    add(`${nice} ${name === 'Its properties' ? 'were' : 'was'} changed${times(n)}${who.size ? `, by ${joinNames([...who])}` : ''}.`, p.line);
  }
  const cutOut = [...had].filter(([k, p]) => p.name && !has.has(k)).map(([, p]) => `‘${p.name}’`);
  if (cutOut.length) add(`${joinNames(cutOut.slice(0, 3))} ${cutOut.length === 1 ? 'was' : 'were'} taken out.`);
  if (!out.length) add(`‘${title}’ was changed.`);
  return out.length > MOST_NEWS ? [...out.slice(0, MOST_NEWS - 1), { words: `And ${out.length - MOST_NEWS + 1} more changes in ‘${title}’.`, path }] : out;
}

/** What was still to come then and is late now. */
function lateNow(boxes: readonly Box[], at: string, today: string, path: string): News[] {
  const late = boxes.filter((t) => !t.done && t.due && t.due >= at && t.due < today);
  return late.length ? [{ words: late.length === 1 ? `‘${late[0].words}’ is now late.` : `${late.length} tasks are now late, the first ‘${late[0].words}’.`, tone: 'late', path, line: late[0].line }] : [];
}
