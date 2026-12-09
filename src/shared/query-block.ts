// One query block (3.1 wave B, #1): a ```query block lists notes, tasks and typed lines (src/shared/line-records.ts)
// with their fields, one rule a line, read the way people write them:
//
//   from notes | tasks | lines | ideas | decisions | quotes …   (several with commas; notes when not said)
//   where status is active        where cost > 20       where due before next week     where owner exists
//   where room contains kitchen and cost < 100            tag #client       path includes Projects
//   not done | done | overdue | due before tomorrow …     (every ```tasks rule works for tasks)
//   sort by modified desc         group by status         limit 20
//   show table | list | board | calendar                   fields title, status, due
//   ai summary: summary in 12 words                        (an AI field: filled only when asked, kept in the note)
//
// Field names are the notes' properties and inline fields, a line's [fields], and these built in: title, path,
// folder, tags, modified, type, kind (note, task or line), text, due, done, project. A ```tasks block is the same
// thing with "from tasks" implied (src/shared/task-query.ts), and keeps working as it always has.
// Pure: main/query-block.ts gathers the rows, lib/queryBlock.ts draws them. Tests: tests/query-block-31.test.mjs.

import type { PropValue } from './frontmatter';
import { parseTaskQuery, ruleDay, runTaskQuery } from './task-query';
import type { VaultTask } from './tasks';
import { singularType } from './line-records';

export type QueryView = 'table' | 'list' | 'board' | 'calendar';
export type QueryOp = 'is' | 'is-not' | 'contains' | 'not-contains' | 'gt' | 'lt' | 'gte' | 'lte' | 'exists' | 'missing';

export interface QueryCond {
  field: string;
  op: QueryOp;
  value: string;
}

export interface QueryBlock {
  /** "notes", "tasks", "lines" or a line type ("idea"). */
  from: string[];
  where: QueryCond[][];
  tags: { tag: string; not: boolean }[];
  paths: { words: string; not: boolean }[];
  /** Lines the ```tasks block reads (for tasks only). */
  taskLines: string[];
  sort: { field: string; desc: boolean } | null;
  group: string | null;
  limit: number;
  view: QueryView;
  fields: string[];
  /** AI fields (3.1 wave B2): "ai summary: summary in 12 words". Filled only on request, kept in each note's properties. */
  ai: AiField[];
  unread: string[];
}

/** One AI field: the property it fills and the short instruction the model follows over the note. */
export interface AiField {
  field: string;
  instruction: string;
}

export interface QueryRow {
  kind: 'note' | 'task' | 'line';
  title: string;
  path: string;
  line?: number;
  /** A task's words after its box, to tick it. */
  text?: string;
  done?: boolean;
  fields: Record<string, PropValue>;
}

export interface QueryResult {
  view: QueryView;
  columns: string[];
  rows: QueryRow[];
  groups: { name: string; rows: QueryRow[] }[] | null;
  /** The field the calendar is laid out by. */
  dateField: string | null;
  total: number;
  unread: string[];
  from: string[];
  /** The block's AI fields, if any (3.1 wave B2). */
  ai: AiField[];
}

export const QUERY_LIMIT = 500;

const localDay = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const OPS: [RegExp, QueryOp][] = [
  [/^(.+?)\s+(?:is not|isn't|!=|≠)\s+(.+)$/i, 'is-not'],
  [/^(.+?)\s+(?:does not contain|not contains|doesn't contain)\s+(.+)$/i, 'not-contains'],
  [/^(.+?)\s+(?:contains|has|includes)\s+(.+)$/i, 'contains'],
  // "at least" / "at most" as words of their own ("cat most likely" is no comparison).
  [/^(.+?)(?:\s*(?:>=|≥)\s*|\s+at least\s+)(.+)$/i, 'gte'],
  [/^(.+?)(?:\s*(?:<=|≤)\s*|\s+at most\s+)(.+)$/i, 'lte'],
  [/^(.+?)\s*(?:>|\s+after\s+|\s+more than\s+)\s*(.+)$/i, 'gt'],
  [/^(.+?)\s*(?:<|\s+before\s+|\s+less than\s+)\s*(.+)$/i, 'lt'],
  [/^(.+?)\s+(?:is|=|==|equals)\s+(.+)$/i, 'is'],
];

function readCond(words: string): QueryCond | null {
  const w = words.trim();
  let m = /^(.+?)\s+(?:exists|is set|is not empty)$/i.exec(w);
  if (m) return { field: m[1].trim().toLowerCase(), op: 'exists', value: '' };
  m = /^(.+?)\s+(?:is empty|is missing|missing|is not set)$/i.exec(w);
  if (m) return { field: m[1].trim().toLowerCase(), op: 'missing', value: '' };
  m = /^no\s+(.+)$/i.exec(w);
  if (m) return { field: m[1].trim().toLowerCase(), op: 'missing', value: '' };
  for (const [re, op] of OPS) {
    const x = re.exec(w);
    if (x && x[1].trim() && x[2].trim()) return { field: x[1].trim().toLowerCase(), op, value: x[2].trim().replace(/^["“']|["”']$/g, '') };
  }
  return null;
}

/** A line the task query reads: a rule, or a sort or limit it understands ("sorted by date" isn't one). */
function taskLine(l: string): boolean {
  const t = parseTaskQuery(l, '2000-01-01');
  return t.rules.length > 0 || (/^(sort|limit)\b/.test(l) && !t.unread.length);
}

/** The block's words read into its parts. */
export function parseQueryBlock(source: string): QueryBlock {
  const q: QueryBlock = { from: [], where: [], tags: [], paths: [], taskLines: [], sort: null, group: null, limit: 50, view: 'table', fields: [], ai: [], unread: [] };
  const all = source.split(/\r?\n/);
  // A block reads its first 60 lines; the rest is said, never dropped unseen (3.1 review).
  const past = all.slice(60).filter((l) => l.trim()).length;
  for (const raw of all.slice(0, 60)) {
    const line = raw.trim();
    if (!line || line.startsWith('//') || /^#(\s|$)/.test(line)) continue;
    const l = line.toLowerCase();
    let m: RegExpExecArray | null;
    if ((m = /^(?:from|list|show me)\s+(.+)$/i.exec(line)) && !/^(table|list|board|calendar)$/i.test(m[1].trim())) {
      for (const s of m[1].split(/\s*(?:,|\band\b)\s*/)) {
        const w = s.trim().toLowerCase();
        if (!w) continue;
        if (w === 'notes' || w === 'note' || w === 'pages') q.from.push('notes');
        else if (w === 'tasks' || w === 'task' || w === 'to-dos' || w === 'todos') q.from.push('tasks');
        else if (w === 'lines' || w === 'line' || w === 'records' || w === 'typed lines') q.from.push('lines');
        else q.from.push(singularType(w));
      }
    } else if ((m = /^(?:show|view|as)\s+(?:a\s+|as\s+)?(table|list|board|calendar)$/i.exec(line))) q.view = m[1].toLowerCase() as QueryView;
    else if ((m = /^(?:sort|order)\s+by\s+(.+?)(?:\s+(asc|desc|ascending|descending|reverse|newest first|oldest first))?$/i.exec(line))) {
      const dir = (m[2] ?? '').toLowerCase();
      q.sort = { field: m[1].trim().toLowerCase(), desc: dir.startsWith('desc') || dir === 'reverse' || dir === 'newest first' };
    } else if ((m = /^group\s+by\s+(.+)$/i.exec(line))) q.group = m[1].trim().toLowerCase();
    else if ((m = /^limit\s+(\d{1,4})$/i.exec(line))) q.limit = Math.max(1, Math.min(QUERY_LIMIT, Number(m[1])));
    else if ((m = /^ai\s+([\p{L}\p{N}_-][\p{L}\p{N} _-]{0,39}?)\s*:\s*(.+)$/iu.exec(line))) {
      const field = m[1].trim().toLowerCase().replace(/\s+/g, '-');
      if (!q.ai.some((a) => a.field === field) && q.ai.length < 6) q.ai.push({ field, instruction: m[2].trim().slice(0, 300) });
    } else if ((m = /^(?:fields|columns|with)\s+(.+)$/i.exec(line))) q.fields = m[1].split(/\s*,\s*/).map((x) => x.trim().toLowerCase()).filter(Boolean);
    else if ((m = /^(not\s+)?tag(?:ged)?\s+#?([\p{L}\p{N}_/-]+)$/iu.exec(line))) q.tags.push({ tag: m[2].toLowerCase(), not: !!m[1] });
    else if ((m = /^(not\s+)?(?:path|folder)\s+(?:includes|is|in)\s+(.+)$/i.exec(line))) q.paths.push({ words: m[2].trim().toLowerCase(), not: !!m[1] });
    else if ((m = /^(?:where|and|if)\s+(.+)$/i.exec(line))) {
      const conds = m[1].split(/\s+and\s+/i).map(readCond);
      if (conds.every(Boolean)) q.where.push(conds as QueryCond[]);
      else q.unread.push(line);
    } else if (taskLine(l)) q.taskLines.push(line);
    else q.unread.push(line);
  }
  if (past) q.unread.push(`the ${past} ${past === 1 ? 'line' : 'lines'} after the first 60`);
  if (!q.from.length) q.from.push(q.taskLines.length ? 'tasks' : 'notes');
  return q;
}

const lower = (v: unknown) => String(v ?? '').toLowerCase();

/** A row's value for a field: its own fields first, then the built-ins. */
export function rowValue(r: QueryRow, field: string): PropValue | undefined {
  const f = field.toLowerCase();
  if (f === 'kind') return r.kind;
  if (f === 'title' || f === 'name') return r.title;
  if (f === 'path' || f === 'file') return r.path;
  if (f === 'folder') return r.path.includes('/') ? r.path.slice(0, r.path.lastIndexOf('/')) : '';
  // Its own fields only ("constructor" or "toString" is no field of a note's).
  if (Object.hasOwn(r.fields, f)) return r.fields[f];
  const hit = Object.keys(r.fields).find((k) => k.toLowerCase() === f);
  return hit ? r.fields[hit] : undefined;
}

const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}/.test(s);
function comparable(v: PropValue | undefined, want: string, today: string): [number | string, number | string] | null {
  if (v === undefined || v === null) return null;
  const sv = Array.isArray(v) ? String(v[0] ?? '') : String(v);
  const day = ruleDay(want, today);
  if (day && isDay(sv)) return [sv.slice(0, 10), day];
  const n = Number(sv);
  const w = Number(want);
  if (Number.isFinite(n) && Number.isFinite(w) && sv.trim() !== '' && want.trim() !== '') return [n, w];
  return [sv.toLowerCase(), want.toLowerCase()];
}

export function condMatches(r: QueryRow, c: QueryCond, today: string): boolean {
  const v = rowValue(r, c.field);
  const empty = v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);
  if (c.op === 'exists') return !empty;
  if (c.op === 'missing') return empty;
  const want = c.value.replace(/^#/, '');
  if (c.op === 'contains' || c.op === 'not-contains') {
    const has = Array.isArray(v) ? v.some((x) => lower(x).replace(/^#/, '').includes(want.toLowerCase())) : lower(v).includes(want.toLowerCase());
    return c.op === 'contains' ? has : !has;
  }
  if (c.op === 'is' || c.op === 'is-not') {
    let same: boolean;
    if (Array.isArray(v)) same = v.some((x) => lower(x).replace(/^#|\[\[|\]\]/g, '') === want.toLowerCase());
    else if (typeof v === 'boolean') same = v === /^(true|yes|done|ticked)$/i.test(want);
    else {
      const pair = comparable(v, want, today);
      same = !!pair && pair[0] === pair[1];
      if (!same) same = lower(v).replace(/\[\[|\]\]/g, '') === want.toLowerCase();
    }
    return c.op === 'is' ? same : !same;
  }
  // Nothing there is never more or less than anything (an empty cost once counted as under 100).
  if (empty) return false;
  const pair = comparable(v, want, today);
  if (!pair) return false;
  const [a, b] = pair;
  if (c.op === 'gt') return a > b;
  if (c.op === 'lt') return a < b;
  if (c.op === 'gte') return a >= b;
  return a <= b;
}

const tagsOf = (r: QueryRow): string[] => {
  const t = r.fields.tags;
  return (Array.isArray(t) ? t : typeof t === 'string' ? t.split(/[\s,]+/) : []).map((x) => lower(x).replace(/^#/, '')).filter(Boolean);
};

const blank = (v: PropValue | undefined) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);

/** Two rows in a field's order (`desc`: largest first); rows with nothing there come last either way. */
function compare(a: QueryRow, b: QueryRow, field: string, desc = false): number {
  const x = rowValue(a, field);
  const y = rowValue(b, field);
  const ex = blank(x);
  const ey = blank(y);
  if (ex || ey) return ex && ey ? 0 : ex ? 1 : -1;
  return (desc ? -1 : 1) * order(x, y);
}

function order(x: PropValue | undefined, y: PropValue | undefined): number {
  const nx = Number(x);
  const ny = Number(y);
  if (Number.isFinite(nx) && Number.isFinite(ny)) return nx - ny;
  return String(x).localeCompare(String(y), undefined, { numeric: true, sensitivity: 'base' });
}

export interface QuerySources {
  notes(): QueryRow[];
  tasks(): VaultTask[];
  lines(): QueryRow[];
}

/** A task as a row. */
export function taskRow(t: VaultTask): QueryRow {
  return {
    kind: 'task',
    title: t.words,
    path: t.path,
    line: t.line,
    text: t.text,
    done: t.done,
    fields: { type: 'task', text: t.words, due: t.due, done: t.done, project: t.projectName, tags: t.allTags, note: t.title, modified: localDay(t.mtime), ...(t.priority ? { priority: t.priority } : {}), ...(t.parts ? { parts: `${t.parts.done}/${t.parts.total}` } : {}) },
  };
}

/** The rows a block asks for, grouped and limited, with the columns to show. */
export function runQueryBlock(q: QueryBlock, src: QuerySources, today: string): QueryResult {
  let rows: QueryRow[] = [];
  const types = q.from.filter((f) => f !== 'notes' && f !== 'tasks' && f !== 'lines');
  if (q.from.includes('notes')) rows.push(...src.notes());
  if (q.from.includes('tasks')) {
    let tasks = src.tasks();
    if (q.taskLines.length) {
      const tq = parseTaskQuery(q.taskLines.join('\n'), today);
      tasks = runTaskQuery(tasks, { ...tq, limit: QUERY_LIMIT, sort: tq.sort }, today).tasks;
    }
    rows.push(...tasks.map(taskRow));
  }
  if (q.from.includes('lines') || types.length) {
    const lines = src.lines();
    rows.push(...(q.from.includes('lines') ? lines : lines.filter((r) => types.includes(lower(r.fields.type)))));
  }
  rows = rows.filter((r) => {
    for (const t of q.tags) if (tagsOf(r).some((x) => x === t.tag || x.startsWith(`${t.tag}/`)) === t.not) return false;
    for (const p of q.paths) if (r.path.toLowerCase().includes(p.words) === p.not) return false;
    return q.where.every((group) => group.every((c) => condMatches(r, c, today)));
  });
  if (q.sort) {
    const { field, desc } = q.sort;
    rows.sort((a, b) => compare(a, b, field, desc));
  } else if (q.from.length === 1 && q.from[0] === 'notes') rows.sort((a, b) => compare(a, b, 'modified', true));
  const total = rows.length;
  rows = rows.slice(0, q.limit);
  // The columns: as asked, else the fields the rows use most (up to five), after the title.
  let columns = q.fields.filter((f) => f !== 'title');
  if (!columns.length) {
    const count = new Map<string, number>();
    for (const r of rows) for (const k of Object.keys(r.fields)) if (!['text', 'note', 'done', 'type'].includes(k) || (k === 'type' && q.from.length > 1)) count.set(k, (count.get(k) ?? 0) + 1);
    columns = [...count.entries()].filter(([k]) => k !== 'tags' || q.view !== 'board').sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k]) => k);
  }
  const groupField = q.group ?? (q.view === 'board' ? (rows.some((r) => rowValue(r, 'status') !== undefined) ? 'status' : 'type') : null);
  let groups: QueryResult['groups'] = null;
  if (groupField) {
    const by = new Map<string, QueryRow[]>();
    for (const r of rows) {
      const v = rowValue(r, groupField);
      const name = v === undefined || v === null || v === '' ? 'None' : Array.isArray(v) ? String(v[0] ?? 'None') : typeof v === 'boolean' ? (v ? 'Yes' : 'No') : String(v).replace(/\[\[|\]\]/g, '');
      if (!by.has(name)) by.set(name, []);
      by.get(name)!.push(r);
    }
    groups = [...by.entries()].map(([name, rs]) => ({ name, rows: rs })).sort((a, b) => (a.name === 'None' ? 1 : b.name === 'None' ? -1 : a.name.localeCompare(b.name, undefined, { numeric: true })));
  }
  let dateField: string | null = null;
  if (q.view === 'calendar') {
    const candidates = [q.sort?.field, 'due', 'date', 'scheduled', 'when', 'by', 'created', 'modified'].filter(Boolean) as string[];
    dateField = candidates.find((f) => rows.some((r) => isDay(String(rowValue(r, f) ?? '')))) ?? 'modified';
  }
  // An AI field is always a column (its cell says when it is not filled yet).
  for (const a of q.ai) if (!columns.includes(a.field)) columns.push(a.field);
  return { view: q.view, columns, rows, groups, dateField, total, unread: q.unread, from: q.from, ai: q.ai };
}

/** A value as short words for a cell. */
export function cellWords(v: PropValue | undefined): string {
  if (v === undefined || v === null) return '';
  if (Array.isArray(v)) return v.map((x) => cellWords(x as PropValue)).filter(Boolean).join(', ');
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  return String(v).replace(/\[\[([^\]|]+\|)?([^\]]+)\]\]/g, '$2');
}
