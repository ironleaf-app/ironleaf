// Sub-tasks and "waiting on" between tasks (3.1 wave B, 9 Dec 2026, gap #5).
//
// Sub-tasks: tick boxes indented under a task are its parts. The parent reads "2/5" wherever it is listed, and when
// the last part is ticked Ironleaf offers to tick the parent too.
//
// Waiting on: a task can name the tasks it needs first with "⛔", by a task's own id ("🆔 call-sam") or by a
// block link ("⛔ [[Kitchen#^tiles]]", or a bare "⛔ ^tiles"). Several are written with commas. While any of them is
// open, the task is waiting: it is dimmed with "Waiting on …" and kept off Today and Plan my day (heldBack in
// src/shared/task-plan.ts asks isWaiting here). Ticking the last one it waits on lets it back in by itself.
//
// The marks are the plain Markdown the common community task format reads ("🆔 abc", "⛔ abc,def"), so a note
// stays the same note in either app.
//
// Pure apart from one small lookup: each side (main, the window) tells this module which ids are open with
// setTaskIds, so heldBack can answer from a line's words alone. Until it is told, nothing waits.

import { readTaskDue } from './hub';
import { TASK_LINE, trackFence, type Fence } from './markdown';

/** A task's own id: "🆔 abc-1". */
const ID_MARK = /🆔️?\s*([A-Za-z0-9][\w-]{0,63})/u;
/** A block id at a line's end: "^abc". */
const BLOCK_END = /\s\^([A-Za-z0-9][A-Za-z0-9-]{0,63})\s*$/;
/** "⛔ a, b" or "⛔ [[Note#^blk]]": up to the next mark, tag or field. */
const WAIT_MARK = /⛔️?\s*((?:\[\[[^\]\n]+\]\]|\^?[A-Za-z0-9][\w-]{0,63})(?:\s*,\s*(?:\[\[[^\]\n]+\]\]|\^?[A-Za-z0-9][\w-]{0,63}))*)/u;

/** The ids a task line answers to: its own 🆔 and its block id (as "^blk"). */
export function taskIdsOf(text: string): string[] {
  const out: string[] = [];
  const id = ID_MARK.exec(text);
  if (id) out.push(id[1]);
  const blk = BLOCK_END.exec(` ${text}`);
  if (blk) out.push(`^${blk[1]}`);
  return out;
}

/** The task's own id (🆔), when written. */
export const taskOwnId = (text: string): string | null => ID_MARK.exec(text)?.[1] ?? null;

/** The ids a task waits on ("⛔ …"), each as an id or "^blk" (a block link's note is a hint only). */
export function waitsOnIds(text: string): string[] {
  const m = WAIT_MARK.exec(text);
  if (!m) return [];
  return m[1]
    .split(/\s*,\s*/)
    .map((x) => {
      const link = /^\[\[[^\]#|]*#\^([A-Za-z0-9-]+)/.exec(x);
      if (link) return `^${link[1]}`;
      return x.trim();
    })
    .filter(Boolean);
}

/** New words for a line, with the waiting marks and own id the old words had. */
export function keepDepMarks(words: string, was: string): string {
  const marks = [ID_MARK, WAIT_MARK].map((m) => m.exec(was)?.[0].trim() ?? '').filter(Boolean);
  const blk = BLOCK_END.exec(words);
  return blk ? `${words.slice(0, blk.index)} ${marks.join(' ')}${words.slice(blk.index)}` : [words.trimEnd(), ...marks].join(' ');
}

/** The line with its waiting marks and own id taken off (for words shown to a person). */
export function stripDepMarks(text: string): string {
  return text.replace(WAIT_MARK, ' ').replace(ID_MARK, ' ').replace(/\s{2,}/g, ' ').trim();
}

/** A line's waiting set to these ids (empty: off). Keeps a block id last. */
export function setWaitsOn(line: string, ids: string[]): string {
  let next = line.replace(new RegExp(`\\s*${WAIT_MARK.source}`, 'u'), '');
  if (!ids.length) return next;
  const mark = ` ⛔ ${ids.join(',')}`;
  const blk = /\s\^[A-Za-z0-9][A-Za-z0-9-]{0,63}\s*$/.exec(next);
  if (blk) return next.slice(0, blk.index) + mark + next.slice(blk.index);
  next = next.replace(/\s+$/, '');
  return next + mark;
}

/** A line given its own id (🆔), unless it has one: returns the line and the id. */
export function ensureTaskId(line: string, make: () => string = () => Math.random().toString(36).slice(2, 8)): { line: string; id: string } {
  const have = taskOwnId(line);
  if (have) return { line, id: have };
  const id = make();
  const blk = /\s\^[A-Za-z0-9][A-Za-z0-9-]{0,63}\s*$/.exec(line);
  const mark = ` 🆔 ${id}`;
  return { line: blk ? line.slice(0, blk.index) + mark + line.slice(blk.index) : line.replace(/\s+$/, '') + mark, id };
}

// ── One note's tree ──────────────────────────────────────────────────────────────────────────────────────────────────

export interface TreeNode {
  line: number;
  indent: number;
  done: boolean;
  /** The task line just above it with less indent, when it sits inside one. */
  parent: number | null;
  /** Its parts (every task indented under it, at any depth). */
  total: number;
  doneCount: number;
}

const indentOf = (l: string) => /^[ \t]*/.exec(l)![0].replace(/\t/g, '    ').length;

/** Each task line's place in its note's outline: its parent task and how many of its parts are done. */
export function taskTree(content: string): Map<number, TreeNode> {
  const out = new Map<number, TreeNode>();
  if (!/\[[^\]]\]/.test(content)) return out;
  const lines = content.split(/\r?\n/);
  let fence: Fence | null = null;
  const stack: TreeNode[] = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const st = trackFence(l, fence);
    fence = st.fence;
    if (st.skip) continue;
    if (!l.trim()) continue;
    const ind = indentOf(l);
    const m = TASK_LINE.exec(l);
    // A line that is not a task closes every task at its indent or deeper (a new paragraph or heading ends them).
    while (stack.length && stack[stack.length - 1].indent >= ind) stack.pop();
    if (!m || !m[4].trim()) {
      if (ind === 0) stack.length = 0;
      continue;
    }
    const done = m[2] === 'x' || m[2] === 'X' || m[2] === '-';
    const node: TreeNode = { line: i, indent: ind, done, parent: stack.length ? stack[stack.length - 1].line : null, total: 0, doneCount: 0 };
    for (const up of stack) {
      up.total++;
      if (done) up.doneCount++;
    }
    out.set(i, node);
    stack.push(node);
  }
  return out;
}

/** Whether ticking this line finished every part of its parent (the parent still open): the parent's line, else null. */
export function parentNowComplete(content: string, line: number): number | null {
  const tree = taskTree(content);
  const me = tree.get(line);
  if (!me || me.parent === null) return null;
  const p = tree.get(me.parent);
  if (!p || p.done || p.total === 0) return null;
  return p.doneCount === p.total ? p.line : null;
}

// ── Across the notes ─────────────────────────────────────────────────────────────────────────────────────────────────

export interface TaskIdInfo {
  done: boolean;
  /** Its words to show (short). */
  words: string;
  path: string;
  line: number;
  /** What it waits on itself (for the chain). */
  waits: string[];
}

/** Every task id in these notes (🆔 and block ids on task lines) with whether it is done. */
export function scanTaskIds(notes: Iterable<{ path: string; content: string }>): Map<string, TaskIdInfo> {
  const out = new Map<string, TaskIdInfo>();
  for (const n of notes) {
    const c = n.content;
    if (!c || (!c.includes('🆔') && !c.includes('^'))) continue;
    const lines = c.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (!l.includes('🆔') && !l.includes('^')) continue;
      const m = TASK_LINE.exec(l);
      if (!m) continue;
      const ids = taskIdsOf(m[4]);
      if (!ids.length) continue;
      const done = m[2] === 'x' || m[2] === 'X' || m[2] === '-';
      const words = shortWords(m[4]);
      for (const id of ids) if (!out.has(id) || (out.get(id)!.done && !done)) out.set(id, { done, words, path: n.path, line: i, waits: waitsOnIds(m[4]) });
    }
  }
  return out;
}

/** A task's words, without its marks or its day; shown whole (3.1, 10 Dec 2026: labels wrap, never cut with …, t207). */
export function shortWords(text: string): string {
  const w = stripDepMarks(text)
    .replace(/\s\^[A-Za-z0-9-]+\s*$/, '')
    .replace(/[📅⏳🛫➕✅❌⏰]️?\s*\d{4}-\d{2}-\d{2}(?:\s+\d{2}:\d{2})?/gu, '')
    .replace(/[🔺⏫🔼🔽⏬]/gu, '')
    .replace(/\[\[([^\]|]+\|)?([^\]]+)\]\]/g, '$2')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return readTaskDue(w).words || w;
}

let known: ReadonlyMap<string, TaskIdInfo> | (() => ReadonlyMap<string, TaskIdInfo>) | null = null;

/** Tell this side which task ids there are (a map, or a function giving the current one). */
export function setTaskIds(map: ReadonlyMap<string, TaskIdInfo> | (() => ReadonlyMap<string, TaskIdInfo>) | null): void {
  known = map;
}

const idsNow = (): ReadonlyMap<string, TaskIdInfo> | null => (typeof known === 'function' ? known() : known);

/** The open tasks a line still waits on (empty: it waits on nothing, or nothing it names is open). */
export function waitingOn(text: string): (TaskIdInfo & { id: string })[] {
  if (!text.includes('⛔')) return [];
  const map = idsNow();
  if (!map) return [];
  const out: (TaskIdInfo & { id: string })[] = [];
  for (const id of waitsOnIds(text)) {
    const t = map.get(id);
    if (t && !t.done) out.push({ ...t, id });
  }
  return out;
}

/** Whether a task is waiting on an open task (so it stays off Today and Plan my day). */
export const isWaiting = (text: string): boolean => waitingOn(text).length > 0;

/** The chain a task waits along: what it waits on, what that waits on, and so on (open ones; no loops). */
export function waitChain(text: string, max = 6): (TaskIdInfo & { id: string })[] {
  const map = idsNow();
  if (!map) return [];
  const out: (TaskIdInfo & { id: string })[] = [];
  const seen = new Set<string>();
  let next = waitsOnIds(text);
  while (next.length && out.length < max) {
    const id = next.find((x) => !seen.has(x) && map.get(x) && !map.get(x)!.done);
    if (!id) break;
    seen.add(id);
    const t = map.get(id)!;
    out.push({ ...t, id });
    next = t.waits;
  }
  return out;
}

