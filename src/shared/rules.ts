// Rules and buttons (3.1 wave B, #4; expanded Phase 5B).
// Multi-trigger local automations engine with an off switch, activity journal, and Undo:
//
// Triggers (8):
//   task-ticked       when a task tagged #x is ticked
//   note-made         when a note is created in folder F
//   property-changed  when frontmatter property K changes to V (or any value)
//   meeting-ended     when a meeting recording finishes its write-up
//   email-filed       when an Outlook/IMAP email is filed to a folder/client
//   scan-filed        when a scanned page is filed into a folder
//   schedule          every day, weekday, Friday or month, at a time (9.0; src/shared/rule-clock.ts)
//   date-arrives      when the day in a note's property comes, or so many days before it (9.0)
//
// Actions (7):
//   append-line (legacy alias: add-line)  append a line to a target note
//   apply-template                        apply a template to the triggering note
//   set-property                          update a frontmatter property on the triggering note
//   add-task                              append a `- [ ] ...` task to a target note (default Inbox/Tasks.md)
//   post-channel-recap                    record/post a summary entry into a Team Channel
//   make-note                             make a note, from a template when one is named (9.0)
//   remind                                a notice on this PC and in the bell (9.0)
//
// A rule on a schedule has no note of its own, so it only does what needs none (`actionsFor`).
// And ```button blocks in notes, one setting a line; several things to do are done in turn (9.0).
// No AI step. Pure: main/rules.ts runs the rules on events, lib/buttonBlock.ts draws and presses buttons.
// Tests in tests/rules-31.test.mjs, tests/rules-safe-31.test.mjs, and tests/phase5-blocks-rules-shares.test.mjs.

import { TASK_LINE } from './markdown';
import { plural } from './words';
import { changeProps, frontMatterRange, readProps } from './frontmatter';
import { parseDocument, isMap } from 'yaml';
import { cleanTime, everyWords, RULE_EVERY, timeWords, type Arrival, type RuleClock, type RuleEvery, type Schedule } from './rule-clock';

export const RULE_TRIGGERS = [
  'task-ticked',
  'note-made',
  'property-changed',
  'meeting-ended',
  'email-filed',
  'scan-filed',
  'schedule',
  'date-arrives',
] as const;

export type RuleTriggerKind = (typeof RULE_TRIGGERS)[number];

export const RULE_ACTIONS = [
  'append-line',
  'apply-template',
  'set-property',
  'add-task',
  'post-channel-recap',
  'make-note',
  'remind',
] as const;

/** What a rule can do for each happening. */
export const actionsFor = (when: RuleTriggerKind): readonly RuleActionKind[] =>
  when === 'schedule' ? (['add-task', 'append-line', 'make-note', 'remind'] as const) : RULE_ACTIONS;

export type RuleActionKind = (typeof RULE_ACTIONS)[number];
/** Legacy alias `'add-line'` is preserved alongside `'append-line'` for full backwards compatibility. */
export type RuleThenKind = RuleActionKind | 'add-line';

export type RuleTrigger =
  | { when: 'task-ticked'; tag: string }
  | { when: 'note-made'; folder: string }
  | { when: 'property-changed'; propKey: string; propValue?: string }
  | { when: 'meeting-ended'; folder?: string }
  | { when: 'email-filed'; folder?: string }
  | { when: 'scan-filed'; folder?: string }
  | ({ when: 'schedule' } & Schedule)
  | ({ when: 'date-arrives'; folder?: string } & Arrival);

export type RuleAction =
  | { then: 'add-line' | 'append-line'; note: string; line: string }
  | { then: 'apply-template'; template: string }
  | { then: 'set-property'; setKey: string; setValue: string }
  | { then: 'add-task'; taskText: string; taskTarget?: string }
  | { then: 'post-channel-recap'; channelId: string; recapTemplate?: string }
  | { then: 'make-note'; noteName: string; noteFolder?: string; template?: string }
  | { then: 'remind'; says: string };

export type Rule = { id: string; enabled?: boolean; name?: string } & RuleTrigger & RuleAction;

export type RuleUndoStep =
  | { kind: 'restore-note'; path: string; before: string | null; after: string }
  /** A note the rule made: to the Bin, while it is as it was made. */
  | { kind: 'made-note'; path: string; after: string }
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
  /** How far each rule on the clock has been looked after, by its id. */
  clock?: Record<string, RuleClock>;
  /** The rules on the clock that came with the notes and wait for a yes on this PC, by id. Said to the window, never kept. */
  held?: string[];
}

export const EMPTY_RULES: RulesFile = { on: true, rules: [], log: [] };
export const LOG_MAX = 60;
export const DEFAULT_TASK_TARGET = 'Inbox/Tasks.md';

export const ACTION_LABELS: Record<RuleActionKind, string> = {
  'append-line': 'Append a line to a note',
  'apply-template': 'Apply a template',
  'set-property': 'Set a property',
  'add-task': 'Add a task',
  'post-channel-recap': 'Post a Team Channel recap',
  'make-note': 'Make a note',
  remind: 'Remind you',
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
  if (when === 'schedule') {
    const every = (RULE_EVERY as readonly string[]).includes(S(o.every, 20)) ? (o.every as RuleEvery) : null;
    if (!every) return null;
    const on = Math.min(31, Math.max(1, Math.floor(Number(o.on)) || 1));
    return { when: 'schedule', every, at: cleanTime(o.at), ...(every === 'month' ? { on } : {}) };
  }
  if (when === 'date-arrives') {
    const propKey = S(o.propKey ?? o.key, 80);
    if (!propKey) return null;
    const before = Math.min(365, Math.max(0, Math.floor(Number(o.before)) || 0));
    const folder = stripSlashes(S(o.folder, 200));
    return { when: 'date-arrives', propKey, at: cleanTime(o.at), ...(before ? { before } : {}), ...(o.yearly === true || o.yearly === 'yes' ? { yearly: true } : {}), ...(folder ? { folder } : {}) };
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
  if (!actionsFor(when).includes((thenRaw === 'add-line' ? 'append-line' : thenRaw) as RuleActionKind)) return null;

  if (thenRaw === 'add-line' || thenRaw === 'append-line') {
    const note = stripWiki(S(o.note, 200));
    if (!note) return null;
    const fallbackLine = when === 'task-ticked' ? '- {{task}} ({{date}})' : when === 'schedule' ? '- {{day}} {{date}}' : '- {{title}} ({{date}})';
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
  if (thenRaw === 'make-note') {
    const noteName = S(o.noteName, 160);
    if (!noteName) return null;
    const noteFolder = stripSlashes(S(o.noteFolder, 200));
    const template = S(o.template, 300);
    return { then: 'make-note', noteName, ...(noteFolder ? { noteFolder } : {}), ...(template ? { template } : {}) };
  }
  if (thenRaw === 'remind') {
    const says = S(o.says, 300);
    return says ? { then: 'remind', says } : null;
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
  if (u.kind === 'made-note' && typeof u.path === 'string' && typeof u.after === 'string') return { kind: 'made-note', path: u.path, after: u.after };
  if (u.kind === 'channel-recap' && typeof u.channelId === 'string') {
    return {
      kind: 'channel-recap',
      channelId: S(u.channelId, 160),
      ...(typeof u.messageId === 'string' && u.messageId ? { messageId: S(u.messageId, 160) } : {}),
    };
  }
  return undefined;
}

function cleanClock(raw: unknown, rules: readonly Rule[]): Record<string, RuleClock> {
  const out: Record<string, RuleClock> = {};
  const from = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  for (const r of rules) {
    const c = (Object.hasOwn(from, r.id) ? from[r.id] : null) as Record<string, unknown> | null;
    if ((r.when !== 'schedule' && r.when !== 'date-arrives') || !c || typeof c.at !== 'number' || typeof c.from !== 'number' || typeof c.as !== 'string') continue;
    const seen = Array.isArray(c.seen) ? c.seen.filter((x): x is string => typeof x === 'string').slice(-2000) : [];
    out[r.id] = { as: c.as.slice(0, 600), from: c.from, at: c.at, ...(seen.length ? { seen } : {}) };
  }
  return out;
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
  const clock = cleanClock(r.clock, rules);
  return { on: r.on !== false, rules: rules.slice(0, 100), log, ...(Object.keys(clock).length ? { clock } : {}) };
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
    case 'schedule':
      return `Every ${everyWords(r)} at ${timeWords(r.at)}`;
    case 'date-arrives':
      return `${r.before ? `${plural(r.before, 'day')} before the day in “${r.propKey}”` : `On the day in “${r.propKey}”`}${r.yearly ? ', every year,' : ''} at ${timeWords(r.at)}${r.folder ? ` for notes in “${r.folder}”` : ''}`;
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
    case 'make-note':
      return `make the note “${r.noteName}”${r.noteFolder ? ` in “${r.noteFolder}”` : ''}`;
    case 'remind':
      return 'remind you';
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
  /** The weekday and the month by name, for a rule on a schedule ("Friday", "January 2027"). */
  day?: string;
  month?: string;
  /** The time of day ("3:40 pm"). */
  time?: string;
}

/** The line/text a rule fills in: single-pass substitution so literal tokens inside values stay intact. */
export function fillRuleLine(line: string, v: RuleTemplateVars): string {
  const plainTask = (v.task ?? '').replace(/\s*#[\p{L}\p{N}_/-]+/gu, '').replace(/\s{2,}/g, ' ').trim();
  const title = (v.title ?? v.note).trim();
  return line.replace(/\{\{(task|date|note|title|folder|value|summary|day|month|time)\}\}/g, (_m, k: string) => {
    if (k === 'task') return plainTask;
    if (k === 'date') return v.date;
    if (k === 'note') return v.note ? `[[${v.note}]]` : '';
    if (k === 'day') return v.day ?? '';
    if (k === 'month') return v.month ?? '';
    if (k === 'time') return v.time ?? '';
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

/** Whether the note has this task open already: a rule on the clock never piles up the one you haven't done yet. */
export function hasOpenTask(text: string, line: string): boolean {
  const m = TASK_LINE.exec(line);
  const words = m && taskWords(m[4]);
  return !!words && taskCounts(text).open.has(words);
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

export { parseButtons, writeButtons, type ButtonAction, type ButtonSpec } from './buttons';
