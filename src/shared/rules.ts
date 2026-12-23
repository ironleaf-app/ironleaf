// Rules and buttons (3.1 wave B, #4; expanded Phase 5B).
// Multi-trigger local automations engine with an off switch, activity journal, and Undo:
//
// Triggers (6):
//   task-ticked       when a task tagged #x is ticked
//   note-made         when a note is created in folder F
//   property-changed  when frontmatter property K changes to V (or any value)
//   meeting-ended     when a meeting recording finishes its write-up
//   email-filed       when an Outlook/IMAP email is filed to a folder/client
//   scan-filed        when a scanned page is filed into a folder
//
// Actions (5):
//   append-line (legacy alias: add-line)  append a line to a target note
//   apply-template                        apply a template to the triggering note
//   set-property                          update a frontmatter property on the triggering note
//   add-task                              append a `- [ ] ...` task to a target note (default Inbox/Tasks.md)
//   post-channel-recap                    record/post a summary entry into a Team Channel
//
// and ```button blocks in notes, one setting a line.
// No AI step. Pure: main/rules.ts runs the rules on events, lib/buttonBlock.ts draws and presses buttons.
// Tests in tests/rules-31.test.mjs, tests/rules-safe-31.test.mjs, and tests/phase5-blocks-rules-shares.test.mjs.

import { TASK_LINE } from './markdown';
import { changeProps, frontMatterRange, readProps } from './frontmatter';
import { parseDocument, isMap } from 'yaml';

export const RULE_TRIGGERS = [
  'task-ticked',
  'note-made',
  'property-changed',
  'meeting-ended',
  'email-filed',
  'scan-filed',
] as const;

export type RuleTriggerKind = (typeof RULE_TRIGGERS)[number];

export const RULE_ACTIONS = [
  'append-line',
  'apply-template',
  'set-property',
  'add-task',
  'post-channel-recap',
] as const;

export type RuleActionKind = (typeof RULE_ACTIONS)[number];
/** Legacy alias `'add-line'` is preserved alongside `'append-line'` for full backwards compatibility. */
export type RuleThenKind = RuleActionKind | 'add-line';

export type RuleTrigger =
  | { when: 'task-ticked'; tag: string }
  | { when: 'note-made'; folder: string }
  | { when: 'property-changed'; propKey: string; propValue?: string }
  | { when: 'meeting-ended'; folder?: string }
  | { when: 'email-filed'; folder?: string }
  | { when: 'scan-filed'; folder?: string };

export type RuleAction =
  | { then: 'add-line' | 'append-line'; note: string; line: string }
  | { then: 'apply-template'; template: string }
  | { then: 'set-property'; setKey: string; setValue: string }
  | { then: 'add-task'; taskText: string; taskTarget?: string }
  | { then: 'post-channel-recap'; channelId: string; recapTemplate?: string };

export type Rule = { id: string; enabled?: boolean; name?: string } & RuleTrigger & RuleAction;

export type RuleUndoStep =
  | { kind: 'restore-note'; path: string; before: string | null; after: string }
  | { kind: 'channel-recap'; channelId: string; messageId?: string };

export interface RuleLogEntry {
  id?: string;
  at: number;
  rule: string;
  words: string;
  trigger?: RuleTriggerKind;
  action?: RuleThenKind;
  targetPath?: string;
  undo?: RuleUndoStep;
  undoneAt?: number;
}

export interface RulesFile {
  on: boolean;
  rules: Rule[];
  log: RuleLogEntry[];
}

export const EMPTY_RULES: RulesFile = { on: true, rules: [], log: [] };
export const LOG_MAX = 60;
export const DEFAULT_TASK_TARGET = 'Inbox/Tasks.md';

export const TRIGGER_LABELS: Record<RuleTriggerKind, string> = {
  'task-ticked': 'Task with tag is ticked',
  'note-made': 'Note is created in folder',
  'property-changed': 'Property changes',
  'meeting-ended': 'Meeting write-up finishes',
  'email-filed': 'Email is filed',
  'scan-filed': 'Scan is filed',
};

export const ACTION_LABELS: Record<RuleActionKind, string> = {
  'append-line': 'Append a line to a note',
  'apply-template': 'Apply a template',
  'set-property': 'Set a property',
  'add-task': 'Add a task',
  'post-channel-recap': 'Post a Team Channel recap',
};

const S = (v: unknown, max = 200) => String(v ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, max);
const stripWiki = (v: string) => v.replace(/^\[\[|\]\]$/g, '').trim();
const stripSlashes = (v: string) => v.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').trim();

const VALID_TRIGGERS = new Set<string>(RULE_TRIGGERS);
const VALID_ACTIONS = new Set<string>([...RULE_ACTIONS, 'add-line']);

function cleanTrigger(o: Record<string, unknown>): RuleTrigger | null {
  const when = S(o.when, 40);
  if (!VALID_TRIGGERS.has(when)) return null;
  if (when === 'task-ticked') {
    const tag = S(o.tag, 60).replace(/^#/, '').toLowerCase();
    return tag ? { when: 'task-ticked', tag } : null;
  }
  if (when === 'note-made') {
    const folder = stripSlashes(S(o.folder, 200));
    return folder ? { when: 'note-made', folder } : null;
  }
  if (when === 'property-changed') {
    const propKey = S(o.propKey ?? o.key, 80);
    if (!propKey) return null;
    const propValue = S(o.propValue ?? o.value, 200);
    return propValue ? { when: 'property-changed', propKey, propValue } : { when: 'property-changed', propKey };
  }
  if (when === 'meeting-ended') {
    const folder = stripSlashes(S(o.folder, 200));
    return folder ? { when: 'meeting-ended', folder } : { when: 'meeting-ended' };
  }
  if (when === 'email-filed') {
    const folder = stripSlashes(S(o.folder ?? o.client, 200));
    return folder ? { when: 'email-filed', folder } : { when: 'email-filed' };
  }
  if (when === 'scan-filed') {
    const folder = stripSlashes(S(o.folder, 200));
    return folder ? { when: 'scan-filed', folder } : { when: 'scan-filed' };
  }
  return null;
}

function cleanAction(o: Record<string, unknown>, when: RuleTriggerKind): RuleAction | null {
  let thenRaw = S(o.then, 40);
  // Preserve legacy shorthand where `then` was omitted for task-ticked / note-made.
  if (!thenRaw) {
    if (when === 'task-ticked') thenRaw = 'add-line';
    else if (when === 'note-made') thenRaw = 'apply-template';
  }
  if (!VALID_ACTIONS.has(thenRaw)) return null;

  if (thenRaw === 'add-line' || thenRaw === 'append-line') {
    const note = stripWiki(S(o.note, 200));
    if (!note) return null;
    const fallbackLine = when === 'task-ticked' ? '- {{task}} ({{date}})' : '- {{title}} ({{date}})';
    return {
      then: thenRaw === 'append-line' ? 'append-line' : 'add-line',
      note,
      line: S(o.line, 300) || fallbackLine,
    };
  }
  if (thenRaw === 'apply-template') {
    const template = S(o.template, 300);
    return template ? { then: 'apply-template', template } : null;
  }
  if (thenRaw === 'set-property') {
    const setKey = S(o.setKey ?? o.property ?? o.targetKey, 80);
    const setValue = S(o.setValue ?? o.targetValue, 300);
    return setKey ? { then: 'set-property', setKey, setValue } : null;
  }
  if (thenRaw === 'add-task') {
    const taskText = S(o.taskText ?? o.task, 300);
    if (!taskText) return null;
    const taskTarget = stripWiki(S(o.taskTarget ?? o.target, 200));
    return taskTarget ? { then: 'add-task', taskText, taskTarget } : { then: 'add-task', taskText };
  }
  if (thenRaw === 'post-channel-recap') {
    const channelId = S(o.channelId ?? o.channel, 160);
    if (!channelId) return null;
    const recapTemplate = S(o.recapTemplate ?? o.message, 500);
    return recapTemplate ? { then: 'post-channel-recap', channelId, recapTemplate } : { then: 'post-channel-recap', channelId };
  }
  return null;
}

function cleanUndo(raw: unknown): RuleUndoStep | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const u = raw as Record<string, unknown>;
  if (u.kind === 'restore-note' && typeof u.path === 'string' && typeof u.after === 'string') {
    const before = u.before === null ? null : typeof u.before === 'string' ? u.before : null;
    return { kind: 'restore-note', path: u.path, before, after: u.after };
  }
  if (u.kind === 'channel-recap' && typeof u.channelId === 'string') {
    return {
      kind: 'channel-recap',
      channelId: S(u.channelId, 160),
      ...(typeof u.messageId === 'string' && u.messageId ? { messageId: S(u.messageId, 160) } : {}),
    };
  }
  return undefined;
}

export function cleanRules(raw: unknown): RulesFile {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const rules: Rule[] = [];
  for (const x of Array.isArray(r.rules) ? r.rules : []) {
    const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
    const trigger = cleanTrigger(o);
    if (!trigger) continue;
    const action = cleanAction(o, trigger.when);
    if (!action) continue;
    const id = S(o.id, 40) || Math.random().toString(36).slice(2, 8);
    const name = S(o.name, 100);
    const rule: Rule = {
      id,
      ...(o.enabled === false ? { enabled: false } : {}),
      ...(name ? { name } : {}),
      ...trigger,
      ...action,
    };
    rules.push(rule);
  }
  const log = (Array.isArray(r.log) ? r.log : [])
    .map((l) => (l && typeof l === 'object' ? (l as Record<string, unknown>) : {}))
    .filter((l) => typeof l.at === 'number')
    .map((l): RuleLogEntry => {
      const undo = cleanUndo(l.undo);
      const trigger = typeof l.trigger === 'string' && VALID_TRIGGERS.has(l.trigger) ? (l.trigger as RuleTriggerKind) : undefined;
      const action = typeof l.action === 'string' && VALID_ACTIONS.has(l.action) ? (l.action as RuleThenKind) : undefined;
      return {
        ...(typeof l.id === 'string' && l.id ? { id: S(l.id, 60) } : {}),
        at: l.at as number,
        rule: S(l.rule, 40),
        words: S(l.words, 300),
        ...(trigger ? { trigger } : {}),
        ...(action ? { action } : {}),
        ...(typeof l.targetPath === 'string' && l.targetPath ? { targetPath: S(l.targetPath, 400) } : {}),
        ...(undo ? { undo } : {}),
        ...(typeof l.undoneAt === 'number' ? { undoneAt: l.undoneAt } : {}),
      };
    })
    .slice(-LOG_MAX);
  return { on: r.on !== false, rules: rules.slice(0, 100), log };
}

function triggerWords(r: Rule): string {
  switch (r.when) {
    case 'task-ticked':
      return `When a task tagged #${r.tag} is ticked`;
    case 'note-made':
      return `When a note is made in “${r.folder}”`;
    case 'property-changed':
      return r.propValue
        ? `When “${r.propKey}” changes to “${r.propValue}”`
        : `When “${r.propKey}” changes`;
    case 'meeting-ended':
      return r.folder ? `When a meeting ends in “${r.folder}”` : 'When a meeting write-up finishes';
    case 'email-filed':
      return r.folder ? `When an email is filed to “${r.folder}”` : 'When an email is filed';
    case 'scan-filed':
      return r.folder ? `When a scan is filed in “${r.folder}”` : 'When a scan is filed';
  }
}

function actionWords(r: Rule): string {
  switch (r.then) {
    case 'add-line':
    case 'append-line':
      return `add a line to “${r.note}”`;
    case 'apply-template':
      return `apply “${r.template.split('/').pop()?.replace(/\.md$/i, '')}”`;
    case 'set-property':
      return `set “${r.setKey}” to “${r.setValue}”`;
    case 'add-task':
      return `add a task to “${r.taskTarget || DEFAULT_TASK_TARGET}”`;
    case 'post-channel-recap':
      return `post a recap to #${r.channelId}`;
  }
}

/** A rule in plain words. */
export function ruleWords(r: Rule): string {
  return `${triggerWords(r)}, ${actionWords(r)}`;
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

function propValueToString(v: unknown): string | null {
  if (v === undefined || v === null) return null;
  if (Array.isArray(v)) return v.map((x) => String(x ?? '').trim()).filter(Boolean).join(', ');
  if (typeof v === 'boolean' || typeof v === 'number') return String(v);
  return String(v).trim();
}

export interface PropertyChange {
  key: string;
  from: string | null;
  to: string | null;
}

/** Detects frontmatter properties whose value changed between `before` and `after`. */
export function changedProperties(before: string, after: string): PropertyChange[] {
  const prevProps = readProps(before);
  const nextProps = readProps(after);
  const prevByLower = new Map<string, { key: string; value: string | null }>();
  const nextByLower = new Map<string, { key: string; value: string | null }>();

  for (const [k, v] of Object.entries(prevProps)) prevByLower.set(k.toLowerCase(), { key: k, value: propValueToString(v) });
  for (const [k, v] of Object.entries(nextProps)) nextByLower.set(k.toLowerCase(), { key: k, value: propValueToString(v) });

  const keys = new Set<string>([...prevByLower.keys(), ...nextByLower.keys()]);
  const out: PropertyChange[] = [];
  for (const lk of keys) {
    const prev = prevByLower.get(lk);
    const next = nextByLower.get(lk);
    const fromVal = prev?.value ?? null;
    const toVal = next?.value ?? null;
    if (fromVal !== toVal) {
      out.push({ key: next?.key ?? prev?.key ?? lk, from: fromVal, to: toVal });
    }
  }
  return out;
}

export interface RuleTemplateVars {
  task?: string;
  date: string;
  note: string;
  title?: string;
  folder?: string;
  value?: string;
  summary?: string;
}

/** The line/text a rule fills in: single-pass substitution so literal tokens inside values stay intact. */
export function fillRuleLine(line: string, v: RuleTemplateVars): string {
  const plainTask = (v.task ?? '').replace(/\s*#[\p{L}\p{N}_/-]+/gu, '').replace(/\s{2,}/g, ' ').trim();
  const title = (v.title ?? v.note).trim();
  return line.replace(/\{\{(task|date|note|title|folder|value|summary)\}\}/g, (_m, k: string) => {
    if (k === 'task') return plainTask;
    if (k === 'date') return v.date;
    if (k === 'note') return `[[${v.note}]]`;
    if (k === 'title') return title;
    if (k === 'folder') return v.folder ?? '';
    if (k === 'value') return v.value ?? '';
    if (k === 'summary') return v.summary ?? title;
    return '';
  });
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
