// The buttons in a note: a ```button block, one setting a line, a blank line or a new "label:" between buttons. What a button
// does is a list of steps, done in turn (9.0; one step before that). Pure: lib/buttonBlock.ts draws and presses them,
// components/ButtonDialog.tsx makes them. Tests in tests/rules-31.test.mjs and tests/buttons.test.mjs.

export type ButtonAction =
  | { kind: 'command'; id: string }
  | { kind: 'open'; target: string }
  | { kind: 'template'; name: string }
  /** `to` null: today's note. */
  | { kind: 'task'; words: string; to: string | null }
  /** `to` null: the note the button is in. */
  | { kind: 'line'; words: string; to: string | null }
  /** On the note the button is in; no value takes the property off. */
  | { kind: 'set'; key: string; value: string };

export interface ButtonSpec {
  label: string;
  steps: ButtonAction[];
  /** Lines not understood. */
  unread: string[];
}

export const MAX_STEPS = 12;
const plain = (v: string) => v.replace(/^\[\[|\]\]$/g, '').trim();
const LINE = /^(label|name|run|command|open|template|task|add task|line|add line|set|to)\s*:\s*(.*)$/i;

function stepOf(key: string, val: string): ButtonAction | null {
  if (key === 'run' || key === 'command') return { kind: 'command', id: val.replace(/^command\s+/i, '').trim() };
  if (key === 'open') return { kind: 'open', target: plain(val) };
  if (key === 'template') return { kind: 'template', name: plain(val) };
  if (key === 'task' || key === 'add task') return { kind: 'task', words: val, to: null };
  if (key === 'line' || key === 'add line') return { kind: 'line', words: val, to: null };
  const set = /^([^=:]+?)\s*(?:=|:|\bto\b)\s*(.*)$/.exec(val);
  return set ? { kind: 'set', key: set[1], value: set[2] } : null;
}

export function parseButtons(source: string): ButtonSpec[] {
  const out: ButtonSpec[] = [];
  let cur: ButtonSpec | null = null;
  for (const raw of source.split(/\r?\n/).slice(0, 160)) {
    const line = raw.trim();
    if (!line) {
      cur = null;
      continue;
    }
    const m = LINE.exec(line);
    const key = m?.[1].toLowerCase() ?? '';
    const val = m?.[2].trim() ?? '';
    const named = key === 'label' || key === 'name';
    if (!cur || (named && cur.label)) out.push((cur = { label: '', steps: [], unread: [] }));
    if (named) cur.label = val.slice(0, 60);
    else if (key === 'to') {
      // Where the step above it puts its words.
      const last = cur.steps.at(-1);
      if (last?.kind === 'task' || last?.kind === 'line') last.to = plain(val) || null;
    } else {
      const step = val ? stepOf(key, val) : null;
      if (step && cur.steps.length < MAX_STEPS) cur.steps.push(step);
      else if (!m || val) cur.unread.push(line);
    }
  }
  for (const b of out) if (!b.label) b.label = b.steps[0] ? usualLabel(b.steps[0]) : 'Button';
  return out.slice(0, 8);
}

const oneLine = (s: string) => s.replace(/[\r\n]+/g, ' ').trim();

/** The block's words for these buttons. */
export function writeButtons(buttons: readonly ButtonSpec[]): string {
  return buttons
    .map((b) =>
      [
        `label: ${oneLine(b.label) || (b.steps[0] ? usualLabel(b.steps[0]) : 'Button')}`,
        ...b.steps.flatMap((s) => {
          if (s.kind === 'command') return [`run: ${oneLine(s.id)}`];
          if (s.kind === 'open') return [`open: [[${oneLine(s.target)}]]`];
          if (s.kind === 'template') return [`template: ${oneLine(s.name)}`];
          if (s.kind === 'set') return [`set: ${oneLine(s.key)} = ${oneLine(s.value)}`];
          return [`${s.kind}: ${oneLine(s.words)}`, ...(s.to ? [`to: [[${oneLine(s.to)}]]`] : [])];
        }),
        ...b.unread,
      ].join('\n'),
    )
    .join('\n\n');
}

function usualLabel(a: ButtonAction): string {
  if (a.kind === 'open') return `Open ${a.target}`;
  if (a.kind === 'template') return `New ${a.name}`;
  if (a.kind === 'task') return 'Add the task';
  if (a.kind === 'line') return 'Add the line';
  if (a.kind === 'set') return `Set ${a.key}`;
  return 'Run';
}

/** What a button does, in a few words for the pointer resting on it. */
export function buttonWords(b: ButtonSpec, command: (id: string) => string | undefined = (id) => id): string {
  const say = (a: ButtonAction): string =>
    a.kind === 'open' ? `opens ${a.target}`
    : a.kind === 'template' ? `makes a note from ${a.name}`
    : a.kind === 'task' ? 'adds a task'
    : a.kind === 'line' ? `adds a line${a.to ? ` to ${a.to}` : ''}`
    : a.kind === 'set' ? (a.value ? `sets ${a.key}` : `takes ${a.key} off`)
    : `runs “${command(a.id) ?? a.id}”`;
  if (!b.steps.length) return 'Doesn’t do anything yet';
  return b.steps.map(say).join(', then ').replace(/^./, (c) => c.toUpperCase());
}

/** The note with one ```button block's words changed. `line` is where the block starts, counted from 0. */
export function withButtonBlock(text: string, line: number, was: string, next: string): string | null {
  const lines = text.split('\n');
  const isAt = (i: number) => /^\s*(?:`{3,}|~{3,})\s*button\s*$/i.test(lines[i]?.replace(/\r$/, '') ?? '');
  const wanted = was.replace(/\r/g, '').trimEnd();
  const starts = lines.map((_, i) => i).filter(isAt).toSorted((a, b) => Math.abs(a - line) - Math.abs(b - line));
  for (const at of starts) {
    const end = lines.findIndex((l, i) => i > at && /^\s*(?:`{3,}|~{3,})\s*$/.test(l));
    if (end < 0 || lines.slice(at + 1, end).join('\n').replace(/\r/g, '').trimEnd() !== wanted) continue;
    return [...lines.slice(0, at + 1), ...next.split('\n'), ...lines.slice(end)].join('\n');
  }
  return null;
}
