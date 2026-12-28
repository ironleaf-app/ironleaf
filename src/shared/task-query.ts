// Live task lists inside notes (3.1, 9 Dec 2026; features list item 7): a ```tasks block whose lines say which tasks
// to show, one rule a line, read the way people write them:
//
//   not done                     done
//   due before tomorrow          due after 2026-12-01      due on today      due today
//   overdue                      no due date               has due date
//   path includes Projects/X     not path includes Archive
//   tag #client                  project Bakery fit-out    text includes invoice
//   sort by due | path | title | changed                  limit 20
//
// Days: today, tomorrow, yesterday, a YYYY-MM-DD date, "in 3 days", "3 days ago", "next week" (+7). Lines starting # or //
// are notes to self (a "#tag" line is never one: tags are written "tag #x"). A line not understood is said under the
// list, never silently dropped. Pure: lib/taskBlock.ts draws it over the app's task index (window.nv.tasks.view()),
// ticking through the same task-write path as the Tasks view. Tests: tests/task-query.test.mjs.

import type { VaultTask } from './tasks';

export type TaskRule =
  | { kind: 'done'; done: boolean }
  | { kind: 'due'; op: 'before' | 'after' | 'on'; day: string }
  | { kind: 'overdue' }
  | { kind: 'has-due'; has: boolean }
  | { kind: 'path'; words: string; not: boolean }
  | { kind: 'tag'; tag: string; not: boolean }
  | { kind: 'project'; words: string }
  | { kind: 'text'; words: string; not: boolean };

export interface TaskQuery {
  rules: TaskRule[];
  sort: 'due' | 'path' | 'title' | 'changed' | null;
  limit: number;
  /** Lines that were not understood, as written. */
  unread: string[];
}

export const TASK_QUERY_LIMIT = 200;

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const shift = (today: string, n: number) => {
  const [y, m, d] = today.split('-').map(Number);
  return iso(new Date(y, m - 1, d + n));
};

/** A day as written in a rule, against today (YYYY-MM-DD); null when it isn't one. */
export function ruleDay(words: string, today: string): string | null {
  const w = words.trim().toLowerCase();
  if (w === 'today') return today;
  if (w === 'tomorrow') return shift(today, 1);
  if (w === 'yesterday') return shift(today, -1);
  if (w === 'next week') return shift(today, 7);
  if (w === 'last week') return shift(today, -7);
  let m = /^in (\d{1,4}) days?$/.exec(w);
  if (m) return shift(today, Number(m[1]));
  m = /^(\d{1,4}) days? ago$/.exec(w);
  if (m) return shift(today, -Number(m[1]));
  m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(w);
  if (m) {
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return d.getMonth() === Number(m[2]) - 1 ? iso(d) : null;
  }
  return null;
}

/** The block's words read into rules, against today. */
export function parseTaskQuery(source: string, today: string): TaskQuery {
  const q: TaskQuery = { rules: [], sort: null, limit: 50, unread: [] };
  for (const raw of source.split(/\r?\n/).slice(0, 40)) {
    const line = raw.trim();
    if (!line || line.startsWith('//') || /^#(\s|$)/.test(line)) continue;
    const l = line.toLowerCase();
    let m: RegExpExecArray | null;
    if (l === 'not done' || l === 'open' || l === 'to do' || l === 'todo') q.rules.push({ kind: 'done', done: false });
    else if (l === 'done') q.rules.push({ kind: 'done', done: true });
    else if (l === 'overdue' || l === 'late') q.rules.push({ kind: 'overdue' });
    else if (l === 'no due date' || l === 'no date') q.rules.push({ kind: 'has-due', has: false });
    else if (l === 'has due date' || l === 'has date') q.rules.push({ kind: 'has-due', has: true });
    else if ((m = /^due(?:\s+(before|after|on))?\s+(.+)$/.exec(l))) {
      const day = ruleDay(m[2], today);
      if (day) q.rules.push({ kind: 'due', op: (m[1] as 'before' | 'after' | 'on' | undefined) ?? 'on', day });
      else q.unread.push(line);
    } else if ((m = /^(not\s+)?path\s+(?:includes|has|in)\s+(.+)$/i.exec(line))) q.rules.push({ kind: 'path', words: m[2].trim().replace(/^["']|["']$/g, ''), not: !!m[1] });
    else if ((m = /^(not\s+)?(?:tag|tags)(?:\s+(?:includes|is|has))?\s+#?([\p{L}\p{N}_/-]+)$/iu.exec(line))) q.rules.push({ kind: 'tag', tag: m[2].toLowerCase(), not: !!m[1] });
    else if ((m = /^project(?:\s+(?:is|includes))?\s+(.+)$/i.exec(line))) q.rules.push({ kind: 'project', words: m[1].trim().replace(/^["']|["']$/g, '') });
    else if ((m = /^(not\s+)?(?:text|description)\s+(?:includes|has)\s+(.+)$/i.exec(line))) q.rules.push({ kind: 'text', words: m[2].trim(), not: !!m[1] });
    else if ((m = /^sort(?:\s+by)?\s+(due|path|title|changed|note)$/.exec(l))) q.sort = m[1] === 'note' ? 'path' : (m[1] as TaskQuery['sort']);
    else if ((m = /^limit(?:\s+to)?\s+(\d{1,4})(?:\s+tasks?)?$/.exec(l))) q.limit = Math.max(1, Math.min(TASK_QUERY_LIMIT, Number(m[1])));
    else q.unread.push(line);
  }
  return q;
}

type QueryTask = Pick<VaultTask, 'done' | 'due' | 'path' | 'title' | 'words' | 'text' | 'allTags' | 'projectName' | 'mtime' | 'line'>;

function keeps(t: QueryTask, r: TaskRule, today: string): boolean {
  switch (r.kind) {
    case 'done':
      return t.done === r.done;
    case 'overdue':
      return !t.done && !!t.due && t.due < today;
    case 'has-due':
      return !!t.due === r.has;
    case 'due':
      if (!t.due) return false;
      return r.op === 'before' ? t.due < r.day : r.op === 'after' ? t.due > r.day : t.due === r.day;
    case 'path':
      return t.path.toLowerCase().includes(r.words.toLowerCase()) !== r.not;
    case 'tag':
      return t.allTags.some((x) => x.toLowerCase() === r.tag || x.toLowerCase().startsWith(`${r.tag}/`)) !== r.not;
    case 'project':
      return !!t.projectName && t.projectName.toLowerCase().includes(r.words.toLowerCase());
    case 'text':
      return t.words.toLowerCase().includes(r.words.toLowerCase()) !== r.not;
  }
}

/** The tasks a query keeps, sorted and cut to its limit; `total` is how many matched before the cut. */
export function runTaskQuery<T extends QueryTask>(tasks: readonly T[], q: TaskQuery, today: string): { tasks: T[]; total: number } {
  const kept = tasks.filter((t) => q.rules.every((r) => keeps(t, r, today)));
  const byPath = (a: T, b: T) => a.path.localeCompare(b.path) || a.line - b.line;
  const sort = q.sort ?? 'due';
  kept.sort(
    sort === 'path'
      ? byPath
      : sort === 'title'
        ? (a, b) => a.words.localeCompare(b.words) || byPath(a, b)
        : sort === 'changed'
          ? (a, b) => b.mtime - a.mtime || byPath(a, b)
          : (a, b) => Number(a.done) - Number(b.done) || (a.due ?? '9999').localeCompare(b.due ?? '9999') || byPath(a, b),
  );
  return { tasks: kept.slice(0, q.limit), total: kept.length };
}

/** The words for a task's day on a row: "Today", "Tomorrow", "3 days late", "Fri 11 Dec". */
export function rowDay(due: string | null, today: string): { words: string; tone: 'late' | 'due' | 'later' | 'none' } {
  if (!due) return { words: '', tone: 'none' };
  if (due === today) return { words: 'Today', tone: 'due' };
  if (due === shift(today, 1)) return { words: 'Tomorrow', tone: 'later' };
  const [y, m, d] = due.split('-').map(Number);
  const [ty, tm, td] = today.split('-').map(Number);
  const days = Math.round((new Date(ty, tm - 1, td).getTime() - new Date(y, m - 1, d).getTime()) / 86_400_000);
  if (days > 0) return { words: `${days} ${days === 1 ? 'day' : 'days'} late`, tone: 'late' };
  const date = new Date(y, m - 1, d);
  return { words: date.toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', ...(y !== ty ? { year: 'numeric' } : {}) }), tone: 'later' };
}
