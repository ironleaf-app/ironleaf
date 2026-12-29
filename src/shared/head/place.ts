// Empty your head: where each line goes, and the notes with them in. One pass over each note it touches, so everything put
// away is one step and one Undo. Pure: what the notes say goes in, what they would say comes out; tests/head.test.mjs.

import { plural } from '../words';
import { appendUnder } from '../capture';
import { newLogText, projectLogPath } from '../capture-flows';
import { reminderLineFor } from '../inbox-file';
import { LIST_FLOW, newListText, stateOf } from '../lists';
import { applyProjectEdit, parseProject, serializeProject } from '../project-file';
import { appendReminderLine, REMINDER_HOME } from '../reminders';
import { setRepeat } from '../task-plan';
import { setTaskDue, setTaskWho } from '../tasks';
import type { HeadItem, HeadPlace } from './sort';

/** The notes that hold what has no project: found by their names, or made by them. */
export interface HeadHomes {
  /** Today's note, or the Inbox, as Settings says for things with no project. */
  day: string;
  dayIs: 'daily' | 'inbox';
  ideas: string;
  questions: string;
  shopping: string;
}

export type HeadWhere = { is: 'steps' | 'log' | 'card' | 'list' | 'reminders' | 'ideas' | 'questions' | 'day'; path: string; name: string; heading?: string };

const titleOf = (path: string): string => (path.split('/').pop() ?? path).replace(/\.md$/i, '');

/** Where one line goes. */
export function whereOf(i: HeadItem, homes: HeadHomes): HeadWhere {
  const log = (p: HeadPlace, heading: string): HeadWhere => ({ is: 'log', path: projectLogPath(p.path, p.name), name: p.name, heading });
  const card = (p: HeadPlace, heading: string): HeadWhere => ({ is: 'card', path: p.path, name: p.name, heading });
  const day = (heading: string): HeadWhere => ({ is: 'day', path: homes.day, name: homes.dayIs === 'inbox' ? 'the Inbox' : 'today’s note', heading });
  switch (i.kind) {
    case 'buy': return { is: 'list', path: homes.shopping, name: titleOf(homes.shopping) };
    case 'event': return { is: 'reminders', path: REMINDER_HOME, name: 'Reminders' };
    case 'task':
    case 'ask':
    case 'waiting':
      if (i.project) return { is: 'steps', path: i.project.path, name: i.project.name };
      // What is to be asked is found on the card of whom it is for.
      return i.person && i.kind !== 'task' ? card(i.person, 'To talk about') : day('Tasks');
    case 'question': return i.project ? log(i.project, 'Questions') : { is: 'questions', path: homes.questions, name: titleOf(homes.questions), heading: 'Questions' };
    case 'idea': return i.project ? log(i.project, 'Ideas') : { is: 'ideas', path: homes.ideas, name: titleOf(homes.ideas), heading: 'Ideas' };
    case 'about': return i.person ? card(i.person, 'Notes') : i.project ? log(i.project, 'Log') : day('Captured');
    default: return i.project ? log(i.project, 'Log') : i.person ? card(i.person, 'Notes') : day('Captured');
  }
}

/** Where it goes, in a few words: "Harbour cafe, next steps". */
export function whereWords(w: HeadWhere): string {
  switch (w.is) {
    case 'steps': return w.name;
    case 'log': return `${w.name}, ${w.heading === 'Log' ? 'its log' : (w.heading ?? '').toLowerCase()}`;
    case 'card': return `${w.name}’s card`;
    case 'day': return w.name.replace(/^t/, 'T');
    default: return w.name;
  }
}

/** Its words with whoever it is for linked, so it is found on their page. */
function linked(words: string, p: HeadPlace | undefined): string {
  if (!p || /\[\[/.test(words)) return words;
  const title = titleOf(p.path);
  const first = p.name.split(' ')[0];
  for (const said of [p.name, first]) {
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${said.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'iu');
    const m = re.exec(words);
    if (m) return `${words.slice(0, m.index)}[[${title}${m[0] === title ? '' : `|${m[0]}`}]]${words.slice(m.index + m[0].length)}`;
  }
  return words;
}

/** Where it was read, under it: “Could you send it by Friday?” in [[Plans for the hall]]. */
const read = (i: HeadItem): string => (!i.from ? '' : i.from.quote ? `“${i.from.quote}” in [[${i.from.title}]]` : `From [[${i.from.title}]]`);
const noteOf = (i: HeadItem, words: string): string => (i.from && !words.includes(`[[${i.from.title}`) ? `${words} ([[${i.from.title}]])` : words);

/** A task's line, and where it was read on a line under it. */
const taskOf = (i: HeadItem): string[] => [taskLine(i), ...(i.from ? [`  ${read(i)}`] : [])];
export const taskLine = (i: HeadItem): string => {
  let line = `- [ ] ${linked(i.words, i.person)}`;
  if (i.owner) line = setTaskWho(line, i.owner);
  if (i.repeat) line = setRepeat(line, i.repeat);
  // "Remind Tom to bring the ladder on Thursday": the day is part of what is asked, so its words stay.
  if (i.due && i.kind !== 'task') return `${line} 📅 ${i.due}`;
  return i.due ? setTaskDue(line, i.due, i.time ?? null) : line;
};
const LONG_DAY = (iso: string): string => {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]} ${y}`;
};

/** Rows added to a list's own table: one there already is wanted again, not written twice. */
function onList(text: string | null, things: readonly string[], today: string): string {
  if (text === null) return newListText('Shopping', '', things.map((title) => ({ title })), today);
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  const cells = (l: string) => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim());
  const at = lines.findIndex((l, i) => /^\s*\|/.test(l) && /^\s*\|?[\s:|-]+\|?\s*$/.test(lines[i + 1] ?? '') && lines[i + 1].includes('-'));
  // A list kept as plain lines, or as ticks, goes on that way.
  if (at < 0) {
    const last = lines.findLastIndex((l) => /^\s*[-*+]\s+/.test(l));
    const tick = last >= 0 && /^\s*[-*+]\s+\[.\]/.test(lines[last]);
    if (last < 0) return appendUnder(text, things.map((t) => `- ${t}`), 'Items');
    lines.splice(last + 1, 0, ...things.map((t) => `- ${tick ? '[ ] ' : ''}${t}`));
    return lines.join(eol);
  }
  const heads = cells(lines[at]).map((c) => c.toLowerCase());
  const status = heads.indexOf('status');
  const added = heads.findIndex((h) => /^added/.test(h));
  const flow = LIST_FLOW.Shopping;
  let end = at + 2;
  while (end < lines.length && /^\s*\|/.test(lines[end])) end++;
  const rows: string[] = [];
  for (const thing of things) {
    const had = lines.findIndex((l, i) => i > at + 1 && i < end && cells(l)[0]?.toLowerCase() === thing.toLowerCase());
    if (had < 0) {
      rows.push(`| ${heads.map((_, c) => (c === 0 ? thing.replace(/\|/g, '\\|') : c === status ? flow.statuses[0] : c === added ? today : '')).join(' | ')} |`);
      continue;
    }
    const now = cells(lines[had]);
    if (status > 0 && stateOf('Shopping', now[status] ?? '') !== 'open') lines[had] = `| ${now.map((c, k) => (k === status ? flow.statuses[0] : c)).join(' | ')} |`;
  }
  lines.splice(end, 0, ...rows);
  return lines.join(eol);
}

export interface HeadGroup {
  where: HeadWhere;
  items: HeadItem[];
}

/** The lines by where they go, in the order they were typed. */
export function groupHead(items: readonly HeadItem[], homes: HeadHomes): HeadGroup[] {
  const out = new Map<string, HeadGroup>();
  for (const i of items) {
    const where = whereOf(i, homes);
    const key = `${where.is === 'steps' ? 'steps' : ''}${where.path}`;
    const g = out.get(key);
    if (g) g.items.push(i);
    else out.set(key, { where, items: [i] });
  }
  return [...out.values()];
}

/** A note's text with its lines in. null: the note isn't there yet. */
export function withLines(text: string | null, g: HeadGroup, homes: HeadHomes, now: { date: Date; iso: string; time: string }): string {
  const { where, items } = g;
  if (where.is === 'steps') {
    if (text === null) throw new Error('That project isn’t there any more.');
    const p = parseProject(text, titleOf(where.path));
    for (const i of items) applyProjectEdit(p, { kind: 'add', list: 'next', item: { what: `${linked(i.words, i.person)}${i.repeat ? ` 🔁 ${i.repeat}` : ''}${i.time ? ` at ${i.time}` : ''}`, done: false, ...(i.owner && { who: i.owner }), ...(i.from && { more: read(i) }), ...(i.due ? { when: LONG_DAY(i.due) } : {}) } }, now.iso);
    return serializeProject(p, text);
  }
  if (where.is === 'list') return onList(text, items.flatMap((i) => i.things ?? [i.words]), now.iso);
  if (where.is === 'reminders') {
    let out = text;
    for (const i of items) {
      const [h, m] = (i.time ?? '09:00').split(':').map(Number);
      const day = i.due ?? (h * 60 + m > now.date.getHours() * 60 + now.date.getMinutes() ? now.iso : null);
      const r = day && reminderLineFor(noteOf(i, linked(i.words, i.person)), `${LONG_DAY(day)} ${i.time ?? '09:00'}`, now.date);
      // A day that has gone by, or none: kept as it was typed, never dropped.
      out = r ? appendReminderLine(out, r.line) : appendUnder(out ?? '', taskOf(i), 'Captured');
    }
    return out ?? '';
  }
  let out = text ?? (where.is === 'log' ? newLogText(where.name) : '');
  for (const heading of new Set(items.map((i) => whereOf(i, homes).heading ?? 'Captured'))) {
    const mine = items.filter((i) => (whereOf(i, homes).heading ?? 'Captured') === heading);
    const stamp = where.is === 'day' && heading === 'Captured' ? `${now.time} ` : where.is === 'log' && heading === 'Log' ? `${LONG_DAY(now.iso)} ${now.time} ` : '';
    out = appendUnder(out, mine.flatMap((i) => (i.kind === 'task' || i.kind === 'ask' || i.kind === 'waiting' ? taskOf(i) : [`- ${stamp}${noteOf(i, where.is === 'card' ? i.words : linked(i.words, i.person))}`])), heading);
  }
  return out;
}

/** How many things a group holds: each thing to buy is one. */
export const sizeOf = (g: HeadGroup): number => (g.where.is === 'list' ? g.items.flatMap((i) => i.things ?? [i.words]).length : g.items.length);
/** A group's place, in a few words: a note that takes both questions and notes is said as itself. */
export function groupWords(g: HeadGroup, homes: HeadHomes): string {
  const same = new Set(g.items.map((i) => whereOf(i, homes).heading)).size < 2;
  return whereWords(same ? g.where : { ...g.where, ...(g.where.is === 'log' && { heading: 'Log' }) });
}

/** What is said once it is done: "4 in Harbour cafe, 2 in Shopping and 1 in Reminders"; how many places, past three. */
export function putWords(groups: readonly HeadGroup[]): string {
  if (groups.length > 3) return `${plural(groups.reduce((n, g) => n + sizeOf(g), 0), 'thing')}, in ${plural(groups.length, 'place')}`;
  const parts = groups.map((g) => {
    const n = sizeOf(g);
    return `${n} ${g.where.is === 'card' ? `on ${g.where.name}’s card` : `in ${g.where.name}`}`;
  });
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0] ?? '';
}
