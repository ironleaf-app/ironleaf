// Rules and buttons (3.1 wave B, #4). Two small rules, local only, with an off switch and an activity log:
//
//   when a task tagged #x is ticked  → add a line to [[a note]]   ("{{task}}", "{{date}}" and "{{note}}" filled in)
//   when a note is made in folder F  → apply template T            (only while the note is still empty)
//
// and ```button blocks in notes, one setting a line:
//
//   label: Plan my week          run: command templates          open: [[Weekly plan]]
//   template: Weekly review      task: Ring the plumber          to: [[Home]]   (where task: adds it; today's note when not said)
//
// No AI step. Pure: main/rules.ts runs the rules on writes, lib/buttonBlock.ts draws and presses buttons. Tests in
// tests/rules-31.test.mjs.

import { TASK_LINE } from './markdown';
import { changeProps, frontMatterRange } from './frontmatter';
import { parseDocument, isMap } from 'yaml';

export type Rule =
  | { id: string; when: 'task-ticked'; tag: string; then: 'add-line'; note: string; line: string }
  | { id: string; when: 'note-made'; folder: string; then: 'apply-template'; template: string };

export interface RulesFile {
  on: boolean;
  rules: Rule[];
  log: { at: number; rule: string; words: string }[];
}

export const EMPTY_RULES: RulesFile = { on: true, rules: [], log: [] };
export const LOG_MAX = 60;

const S = (v: unknown, max = 200) => String(v ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, max);

export function cleanRules(raw: unknown): RulesFile {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const rules: Rule[] = [];
  for (const x of Array.isArray(r.rules) ? r.rules : []) {
    const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
    const id = S(o.id, 40) || Math.random().toString(36).slice(2, 8);
    if (o.when === 'task-ticked' && S(o.tag) && S(o.note)) rules.push({ id, when: 'task-ticked', tag: S(o.tag, 60).replace(/^#/, '').toLowerCase(), then: 'add-line', note: S(o.note).replace(/^\[\[|\]\]$/g, ''), line: S(o.line, 300) || '- {{task}} ({{date}})' });
    else if (o.when === 'note-made' && S(o.folder) && S(o.template)) rules.push({ id, when: 'note-made', folder: S(o.folder).replace(/^\/+|\/+$/g, ''), then: 'apply-template', template: S(o.template, 300) });
  }
  const log = (Array.isArray(r.log) ? r.log : [])
    .map((l) => (l && typeof l === 'object' ? (l as Record<string, unknown>) : {}))
    .filter((l) => typeof l.at === 'number')
    .map((l) => ({ at: l.at as number, rule: S(l.rule, 40), words: S(l.words, 300) }))
    .slice(-LOG_MAX);
  return { on: r.on !== false, rules: rules.slice(0, 100), log };
}

/** A rule in plain words. */
export function ruleWords(r: Rule): string {
  return r.when === 'task-ticked' ? `When a task tagged #${r.tag} is ticked, add a line to “${r.note}”` : `When a note is made in “${r.folder}”, apply “${r.template.split('/').pop()?.replace(/\.md$/i, '')}”`;
}

const TAG = /(^|[\s(])#([\p{L}\p{N}_/-]+)/gu;
const tagsOf = (s: string) => [...s.matchAll(TAG)].map((m) => m[2].toLowerCase());
const done = (mark: string) => mark === 'x' || mark === 'X';

/** A task's words without the done mark ("✅ day") ticking may add. */
const taskWords = (w: string) => w.replace(/\s*✅️?\s*\d{4}-\d{2}-\d{2}/u, '').trim();

/** How many open and done tasks a note holds, by their words. */
function taskCounts(text: string): { open: Map<string, number>; done: Map<string, number> } {
  const open = new Map<string, number>();
  const shut = new Map<string, number>();
  for (const l of text.split(/\r?\n/)) {
    const m = TASK_LINE.exec(l);
    if (!m) continue;
    const w = taskWords(m[4]);
    const into = done(m[2]) ? shut : open;
    into.set(w, (into.get(w) ?? 0) + 1);
  }
  return { open, done: shut };
}

/** The task lines ticked by this change (open before, done after), matched by their words: per words, as many as
 *  fewer are open and more are done (3.1 review: a done task with an open twin read as ticked on every save). */
export function newlyTicked(before: string, after: string): { words: string; tags: string[] }[] {
  const b = taskCounts(before);
  const a = taskCounts(after);
  const out: { words: string; tags: string[] }[] = [];
  for (const [words, nowDone] of a.done) {
    const n = Math.min(nowDone - (b.done.get(words) ?? 0), (b.open.get(words) ?? 0) - (a.open.get(words) ?? 0));
    for (let i = 0; i < n; i++) out.push({ words, tags: tagsOf(words) });
  }
  return out;
}

/** The line a rule adds, filled in: in one pass, the task's words as written ("$&" or "{{date}}" in them stay). */
export function fillRuleLine(line: string, v: { task: string; date: string; note: string }): string {
  const plain = v.task.replace(/\s*#[\p{L}\p{N}_/-]+/gu, '').replace(/\s{2,}/g, ' ').trim();
  return line.replace(/\{\{(task|date|note)\}\}/g, (_m, k: string) => (k === 'task' ? plain : k === 'date' ? v.date : `[[${v.note}]]`));
}

/** A note's words with one line added at the end (3.1 wave B2: the one append a rule makes, on disk or in the editor). */
export function appendRuleLine(text: string, line: string): string {
  return `${text.replace(/\s+$/, '')}${text.trim() ? '\n' : ''}${line}\n`;
}

/** How a note came to be made, for the "note made in a folder" rule (3.1 wave B2). `made`: an empty note from the
 *  window (New note, a link, a table or form row). `arrived`: a note that came with its own words (quick capture,
 *  the phone, mail, an assistant or bot). Imports, sync arrivals and restores are never either: they never ask. */
export type MadeHow = 'made' | 'arrived';

/**
 * A template put on a note that arrived with words of its own: the template's properties with the arrival's on top
 * (the arrival's win), the template's body, then the words that came. Properties that can't be read are left as the
 * template has them and the arrival's block is kept as text under it, so nothing that came is lost.
 */
export function withArrivedWords(template: string, arrived: string): string {
  const ar = frontMatterRange(arrived);
  const body = (ar ? arrived.slice(ar.to) : arrived).replace(/^\s+|\s+$/g, '');
  let out = template;
  let kept = '';
  if (ar && ar.yaml.trim()) {
    try {
      const a = parseDocument(ar.yaml, { prettyErrors: false, logLevel: 'error' });
      if (a.errors.length || !isMap(a.contents)) throw new Error('unread');
      const js = a.toJS() as Record<string, unknown>;
      out = changeProps(template, (doc) => {
        for (const [k, v] of Object.entries(js)) doc.set(k, v);
      });
    } catch {
      kept = arrived.slice(0, ar.to).trim();
    }
  }
  const words = [kept, body].filter(Boolean).join('\n\n');
  return words ? `${out.replace(/\s+$/, '')}\n\n${words}\n` : out;
}

// ── Buttons ──────────────────────────────────────────────────────────────────────────────────────────────────────────

export type ButtonAction = { kind: 'command'; id: string } | { kind: 'open'; target: string } | { kind: 'template'; name: string } | { kind: 'task'; words: string; to: string | null };

export interface ButtonSpec {
  label: string;
  action: ButtonAction | null;
  /** Lines not understood. */
  unread: string[];
}

/** A ```button block read: one or more buttons, a blank line or a new "label:" between them. */
export function parseButtons(source: string): ButtonSpec[] {
  const out: ButtonSpec[] = [];
  let cur: ButtonSpec | null = null;
  let to: string | null = null;
  const finish = () => {
    if (cur) {
      if (cur.action?.kind === 'task' && to) cur.action.to = to;
      out.push(cur);
    }
    cur = null;
    to = null;
  };
  for (const raw of source.split(/\r?\n/).slice(0, 40)) {
    const line = raw.trim();
    if (!line) {
      finish();
      continue;
    }
    const m = /^(label|name|run|command|open|template|task|add task|to)\s*:\s*(.+)$/i.exec(line);
    if (!m) {
      (cur ??= { label: '', action: null, unread: [] }).unread.push(line);
      continue;
    }
    const key = m[1].toLowerCase();
    const val = m[2].trim();
    if ((key === 'label' || key === 'name') && cur?.label) finish();
    cur ??= { label: '', action: null, unread: [] };
    const c: ButtonSpec = cur;
    if (key === 'label' || key === 'name') c.label = val.slice(0, 60);
    else if (key === 'run' || key === 'command') c.action = { kind: 'command', id: val.replace(/^command\s+/i, '').trim() };
    else if (key === 'open') c.action = { kind: 'open', target: val.replace(/^\[\[|\]\]$/g, '') };
    else if (key === 'template') c.action = { kind: 'template', name: val.replace(/^\[\[|\]\]$/g, '') };
    else if (key === 'task' || key === 'add task') c.action = { kind: 'task', words: val, to: null };
    else if (key === 'to') to = val.replace(/^\[\[|\]\]$/g, '');
  }
  finish();
  for (const b of out) if (!b.label) b.label = b.action ? defaultLabel(b.action) : 'Button';
  return out.slice(0, 8);
}

function defaultLabel(a: ButtonAction): string {
  if (a.kind === 'open') return `Open ${a.target}`;
  if (a.kind === 'template') return `New ${a.name}`;
  if (a.kind === 'task') return 'Add the task';
  return 'Run';
}
