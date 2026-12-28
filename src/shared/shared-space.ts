// A shared space's home, read the same way on every door (10.0 item 26, 2 Nov 2026: a household or small team sharing
// one bot and one Vault space). The space is one folder of the vault; a bot that looks after it (the former host
// app's vault 'space') writes the marker below when it first writes, so old spaces gain one on their next write and
// nothing else must be migrated. Ironleaf's window, the former host app's Bot space and the /today answer on the
// phone all read through here (the former host app gets a built copy, see tools/build-embedded.mjs), so the three can
// never disagree.
//
//   Who owes what is the Tasks view's own convention (src/shared/tasks.ts): a task naming [[Sam]] is Sam's; a task
//   naming nobody is for everyone. Shared dates are the space's dated tasks and ⏰ reminders due by the end of the
//   week; a space bot's calendar stays conversational (it is not in the notes, so no door can read it the same way).
//
// Pure: the callers read the notes (Ironleaf's main side, the former host app's space tools) and pass their texts
// with the day in the bot's own zone; the tests fix the day (tests/shared-space.test.mjs).

import { dueGroup, findAllTasks } from './tasks';

export const SPACE_MARKER = '.shared-space.json';

/** The marker a space bot leaves in its folder: which bot looks after it. Anything else in the file is ignored. */
export function parseSpaceMarker(text: string): { bot: string } | null {
  let raw: unknown;
  try {
    raw = JSON.parse(String(text ?? ''));
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const bot = (raw as { bot?: unknown }).bot;
  if (typeof bot !== 'string' || !bot.trim()) return null;
  return { bot: bot.trim().slice(0, 80) };
}

/** The space's name as people see it: the folder's last part (Home/Our planning reads Our planning). */
export function spaceName(folder: string): string {
  const last = String(folder ?? '').replace(/\\/g, '/').split('/').map((s) => s.trim()).filter(Boolean).pop() || '';
  return last.slice(0, 80);
}

/** A link's name as people see it: the last part, no .md (People/Sam.md reads Sam). */
export function linkName(link: string): string {
  const last = String(link ?? '').replace(/\\/g, '/').split('/').pop()?.trim() || '';
  return last.replace(/\.md$/i, '').slice(0, 80);
}

export interface SpaceNoteInput {
  /** The note's path in the vault (Home/Our planning/Shopping.md). */
  path: string;
  /** The note's name as people see it. */
  title: string;
  content: string;
}

export interface SpaceTask {
  path: string;
  title: string;
  /** The line from 0, for a tick written back. */
  line: number;
  /** The words after the box, as written (to find the line again). */
  text: string;
  /** The words to show. */
  words: string;
  done: boolean;
  due: string | null;
  time: string | null;
  /** A ⏰ reminder line. */
  reminder: boolean;
  /** The people it names ([[links]]), as written. */
  people: string[];
}

export interface SpaceOwes {
  who: string;
  tasks: SpaceTask[];
}

/** A shared space as the list shows it: its folder, its bot, and how much is open. */
export interface SharedSpaceListItem {
  folder: string;
  name: string;
  bot: string;
  open: number;
  dueToday: number;
  overdue: number;
}

export interface SpaceSummary {
  folder: string;
  name: string;
  notes: { path: string; title: string; open: number; done: number }[];
  /** Every open task and reminder, soonest due first. */
  open: SpaceTask[];
  /** The open ⏰ reminders, soonest first. */
  reminders: SpaceTask[];
  /** Open tasks by who they name, most owed first. */
  owes: SpaceOwes[];
  /** Open tasks naming nobody. */
  everyone: SpaceTask[];
  counts: { notes: number; open: number; overdue: number; dueToday: number; reminders: number };
}

const byDue = (a: SpaceTask, b: SpaceTask): number => {
  if (a.due !== b.due) {
    if (!a.due) return 1;
    if (!b.due) return -1;
    return a.due < b.due ? -1 : 1;
  }
  return (a.time ?? '99:99').localeCompare(b.time ?? '99:99') || a.title.localeCompare(b.title) || a.line - b.line;
};

/** Every task and reminder in the space's notes, gathered the one way, for the day given (YYYY-MM-DD). */
export function summariseSpace(folder: string, notes: SpaceNoteInput[], today: string): SpaceSummary {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(today) ? today : '';
  const ref = day ? new Date(`${day}T12:00:00`) : new Date();
  const open: SpaceTask[] = [];
  const noteRows: SpaceSummary['notes'] = [];
  for (const n of notes) {
    let o = 0;
    let d = 0;
    for (const t of findAllTasks(n.content, ref)) {
      const task: SpaceTask = { path: n.path, title: n.title, line: t.line, text: t.text, words: t.words || t.text.trim(), done: t.done, due: t.due, time: t.time, reminder: t.reminder, people: [...new Set(t.links.map(linkName).filter(Boolean))] };
      if (t.done) d++;
      else {
        o++;
        open.push(task);
      }
    }
    noteRows.push({ path: n.path, title: n.title, open: o, done: d });
  }
  open.sort(byDue);
  const reminders = open.filter((t) => t.reminder);
  const byWho = new Map<string, SpaceTask[]>();
  const everyone: SpaceTask[] = [];
  for (const t of open) {
    if (!t.people.length) everyone.push(t);
    else for (const who of t.people) {
      const list = byWho.get(who) ?? [];
      list.push(t);
      byWho.set(who, list);
    }
  }
  const owes: SpaceOwes[] = [...byWho.entries()].map(([who, tasks]) => ({ who, tasks: [...tasks].sort(byDue) })).sort((a, b) => b.tasks.length - a.tasks.length || a.who.localeCompare(b.who));
  const overdue = open.filter((t) => dueGroup(t, day) === 'overdue').length;
  const dueToday = open.filter((t) => dueGroup(t, day) === 'today').length;
  return { folder, name: spaceName(folder), notes: noteRows.sort((a, b) => a.title.localeCompare(b.title)), open, reminders, owes, everyone, counts: { notes: notes.length, open: open.length, overdue, dueToday, reminders: reminders.length } };
}


// Whole words: space lines wrap where they show (t207 pass 2).


/** Task words for reading aloud: [[Sam]] and [[People/Sam|Sam]] read as Sam, the rest as written. */
export function showWords(words: string): string {
  return String(words ?? '').replace(/\[\[([^\]|#\n]+)(?:#[^\]|\n]*)?(?:\|([^\]\n]*))?\]\]/g, (_m, target, label) => linkName(label || target || ''));
}


