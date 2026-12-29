// One Task (t238 vault rebuild step 1, 12 Nov 2026 to the plan). Next step, action,
// to-do, follow-up, reminder-as-task, run-sheet box and Waiting are one kind: Task. Where it was written (a
// meeting, the inbox, the project, a note) is its source, a field shown as small words under the row — never a
// second copy. "Waiting on someone" is a state of a task (its owner is someone else, or it is marked waiting),
// not a list. Pure: the main side merges its rows through here (Tasks, Today), the window reads the labels,
// and the converter writes vaults that need no merging.

import { isNearKey, isSameKey, lineKeyOf, splitLineIdentity, stepKeyOf, type LineKey, type StepKey } from './one-task';

/** Where one task was written: the project file, a meeting note, the inbox, or another note. */
export type SourceKind = 'project' | 'meeting' | 'inbox' | 'note';

export interface TaskSource {
  kind: SourceKind;
  /** The note it lives in. */
  path: string;
  /** Small words under the row ("in Harbourline Cart Fix", "from Tuesday standup"). */
  label: string;
}

/** One home of a task: a project step (its What's next index) or a note line (its line from 0). */
export type TaskHome = { path: string; index: number } | { path: string; line: number };

const bareTitle = (t: string) => String(t ?? '').replace(/^\d{4}-\d{2}-\d{2}\s*/, '').trim() || String(t ?? '').trim();

/** The small words under a row for one home: the meeting keeps its day (recurring meetings tell apart by it). */
export function sourceLabel(kind: SourceKind, title: string): string {
  const name = kind === 'meeting' ? String(title ?? '').trim() : bareTitle(title);
  if (kind === 'project') return `in ${name || 'the project'}`;
  if (kind === 'meeting') return `from ${name || 'a meeting'}`;
  if (kind === 'inbox') return 'in Inbox';
  return `in ${name || 'a note'}`;
}

export const sourceOf = (kind: SourceKind, path: string, title: string): TaskSource => ({ kind, path, label: sourceLabel(kind, title) });

/** Which kind of home a note is: the inbox (Inbox.md or under Inbox/), a meeting, the project file, or a note. */
export function sourceKindOf(path: string, project: string | null, type?: string): SourceKind {
  if (/(^|\/)inbox(\/|$)/i.test(path) || /(^|\/)inbox\.md$/i.test(path)) return 'inbox';
  if ((type ?? '').toLowerCase() === 'meeting') return 'meeting';
  if (project !== null && project !== undefined && path === project) return 'project';
  return 'note';
}

/** A row as the merge reads it: a project step or a note line, open or done. */
export interface MergeRow {
  words: string;
  /** The line as written (for the ⏳ mark); steps pass their What next line. */
  text: string;
  owner: string;
  due: string | null;
  done: boolean;
  /** A ⏰ line: said at its time, never merged (it rows as itself, as before). */
  reminder?: boolean;
  /** The caller's own number, kept through the merge so groups map back to rows. */
  n?: number;
  project: string | null;
  projectName: string | null;
  home: TaskHome;
  source: TaskSource;
}

interface Keyed extends MergeRow {
  key: LineKey | null;
  stepKey: StepKey;
}

/** Rows grouped into one task each (the merge's grouping; done rows, reminders and rows with no title stay
 *  single). Two rows merge when the one's identity says so (src/shared/one-task.ts: the same words, or near words
 *  since t249 — one's words start with the other's, three words at least — the owner not differing, no guessing)
 *  and they belong to the same project; a row of no project merges against live projects' rows (a daily copy never
 *  rows beside its task). */
export function mergeGroups(rows: readonly MergeRow[], now: Date = new Date()): MergeRow[][] {
  const ref = now instanceof Date ? now : new Date(now);
  const keyed: Keyed[] = rows.map((r) => {
    // Titles compare, tails compare apart (a line's words carry its owner tail; the read strips it, as the
    // project's own steps arrive split).
    const split = splitLineIdentity(r.words, ref);
    const owner = r.owner || split.owner;
    return { ...r, owner, key: lineKeyOf(r.words, ref), stepKey: stepKeyOf({ what: split.title || r.words, ...(owner ? { who: owner } : {}) }) };
  });
  const used = new Array<boolean>(keyed.length).fill(false);
  const sameProject = (a: Keyed, b: Keyed) => {
    if (a.project && b.project) return a.project === b.project;
    if (!!a.project === !!b.project) return false;
    // A row of no project folds against the project's own rows only (the live-steps fold, as before); the tick
    // cascade only reaches the project's notes, so anything wider would tick half the row.
    const owned = a.project ? a : b;
    return owned.source.kind === 'project';
  };
  const mergeable = (a: Keyed, b: Keyed) => {
    if (!a.key || !b.key) return false;
    if (a.done || b.done) return false;
    if (a.reminder || b.reminder) return false;
    if (!sameProject(a, b)) return false;
    return isSameKey(a.stepKey, b.key) || isSameKey(b.stepKey, a.key) || isNearKey(a.stepKey, b.key) || isNearKey(b.stepKey, a.key);
  };
  // Two rows are one only when both start with the same three words, so only those are compared.
  const first = (words: string) => words.split(' ', 3).join(' ');
  const firsts = keyed.map((k) => (k.key && !k.done && !k.reminder ? [...new Set([first(k.stepKey.want), first(k.key.key)])] : []));
  const by = new Map<string, number[]>();
  firsts.forEach((of, i) => { for (const w of of) by.get(w)?.push(i) ?? by.set(w, [i]); });
  const out: MergeRow[][] = [];
  for (let i = 0; i < keyed.length; i++) {
    if (used[i]) continue;
    used[i] = true;
    const group = [keyed[i]];
    const read = new Set(firsts[i]);
    let near = firsts[i].flatMap((w) => by.get(w)!).filter((j) => j > i).sort((a, b) => a - b);
    for (let n = 0; n < near.length; n++) {
      const j = near[n];
      if (used[j] || !group.some((g) => mergeable(g, keyed[j]))) continue;
      used[j] = true;
      group.push(keyed[j]);
      // What starts like the one just joined may belong too, further down the list.
      const more = firsts[j].filter((w) => !read.has(w));
      if (!more.length) continue;
      for (const w of more) read.add(w);
      near = [...near.slice(n + 1), ...more.flatMap((w) => by.get(w)!).filter((k) => k > j)].sort((a, b) => a - b);
      n = -1;
    }
    out.push(group.map(({ key, stepKey: _s, ...rest }) => rest));
  }
  return out;
}


