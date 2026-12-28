// What a person does to how words look, from the bar of tools, the bar over chosen words, the keys, a right click or "/":
// one set of commands, whichever was pressed. The words chosen take the look; with none chosen, the word the caret stands
// in, or else what is typed next (editor/quiet.ts). The file stays Markdown (src/shared/text-style.ts, line-marks.ts).

import { syntaxTree } from '@codemirror/language';
import { ChangeSet, EditorSelection, StateEffect, StateField, type EditorState, type SelectionRange } from '@codemirror/state';
import { EditorView, ViewPlugin } from '@codemirror/view';
import { markLine, markOver, plainWords, type MarkKind, type MarkValue } from '../../../shared/line-marks';
import { LINE_LEAD, lookAt, styleLine, type Align, type LineStyle, type RunStyle, type StyledLine, type TextStyle } from '../../../shared/text-style';
import { barsOf } from '../../../shared/table-row';
import { lineChange, pendingField, setPending, settled, type Pending } from './quiet';
import { tellTools } from './nowEditing';

const KINDS: readonly MarkKind[] = ['bold', 'italic', 'strike', 'highlight'];
/** Lines whose text is not words: code, sums, the properties. */
const NOT_WORDS = /^(?:FencedCode|CodeBlock|BlockMath|HTMLBlock|NvCommentBlock|CommentBlock|Frontmatter|FrontMatter|HorizontalRule)$/;

interface Piece {
  from: number;
  text: string;
}

/** The lines from..to touches, and a table's rows a cell at a time: what one look can be written round. */
function pieces(state: EditorState, from: number, to: number): Piece[] {
  const out: Piece[] = [];
  for (let pos = from; pos <= to; ) {
    const line = state.doc.lineAt(pos);
    pos = line.to + 1;
    if (line.from === to && to > from) break;
    let kind = '';
    for (let n = syntaxTree(state).resolveInner(line.from + (/^\s*/.exec(line.text)![0].length || 0), 1) as { name: string; parent: unknown } | null; n; n = n.parent as typeof n) {
      if (NOT_WORDS.test(n.name)) kind = 'not';
      else if (n.name === 'Table' && line.text.includes('|')) kind ||= 'table';
    }
    if (kind === 'not') continue;
    if (kind !== 'table') {
      out.push({ from: line.from, text: line.text });
      continue;
    }
    if (/^[\s|:-]+$/.test(line.text)) continue;
    const bars = barsOf(line.text);
    const cuts = [...(/^\s*\|/.test(line.text) ? [] : [-1]), ...bars, ...(/\|\s*$/.test(line.text) ? [] : [line.text.length])];
    for (let i = 0; i + 1 < cuts.length; i++) {
      const cell = line.text.slice(cuts[i] + 1, cuts[i + 1]);
      const at = /^\s*/.exec(cell)![0].length;
      if (cell.trim()) out.push({ from: line.from + cuts[i] + 1 + at, text: cell.trim() });
    }
  }
  return out;
}

type Edit = (text: string, from: number, to: number) => StyledLine;

/** Runs an edit over what is chosen, a line at a time, as one step to undo. `whole` lines are edited with nothing chosen. */
function edit(view: EditorView, fn: Edit, whole = false, over?: { from: number; to: number }): boolean {
  if (view.state.readOnly) return false;
  let state = view.state;
  let all = ChangeSet.empty(state.doc.length);
  const ranges: SelectionRange[] = over ? [EditorSelection.range(over.from, over.to)] : [...state.selection.ranges];
  // A word taken because the caret stood in it: the caret stays between the same two letters.
  const into = over ? state.selection.main.head - over.from : 0;
  let did = false;
  for (let i = 0; i < ranges.length; i++) {
    const r = ranges[i];
    const changes: { from: number; to: number; insert: string }[] = [];
    let moved = 0;
    let first: number | null = null;
    let last = 0;
    for (const p of pieces(state, r.from, r.to)) {
      const a = Math.max(0, Math.min(p.text.length, r.from - p.from));
      const b = Math.max(a, Math.min(p.text.length, r.to - p.from));
      if (a === b && !whole) continue;
      const next = fn(p.text, a, b);
      const c = lineChange(p, next.text) as { from: number; to: number; insert: string } | null;
      if (c) changes.push(c);
      first ??= p.from + moved + next.from;
      last = p.from + moved + next.to;
      moved += next.text.length - p.text.length;
    }
    if (!changes.length) continue;
    did = true;
    const set = state.changes(changes);
    state = state.update({ changes: set, filter: false }).state;
    all = all.compose(set);
    for (let k = 0; k < ranges.length; k++) ranges[k] = k === i ? (r.anchor <= r.head ? EditorSelection.range(first ?? r.from, last) : EditorSelection.range(last, first ?? r.from)) : ranges[k].map(set);
  }
  if (!did) return false;
  view.dispatch({
    changes: all,
    selection: over ? EditorSelection.cursor(Math.min(ranges[0].to, ranges[0].from + into)) : EditorSelection.create(ranges, view.state.selection.mainIndex),
    annotations: settled.of(true),
    userEvent: 'input.format',
    scrollIntoView: true,
  });
  return true;
}

/** The word the caret stands inside (not at an end of it: there, a look is for what is typed next). */
function wordRound(state: EditorState): { from: number; to: number } | null {
  const sel = state.selection;
  if (sel.ranges.length > 1 || !sel.main.empty) return null;
  const word = state.wordAt(sel.main.head);
  return word && word.from < sel.main.head && sel.main.head < word.to ? word : null;
}

function wear(view: EditorView, change: (p: Pending) => Pending): boolean {
  if (view.state.readOnly) return false;
  view.dispatch({ effects: setPending.of(change(view.state.field(pendingField, false) ?? { marks: {}, look: {} })) });
  return true;
}

// ── What the words chosen look like now ──

export interface Now extends TextStyle {
  bold: boolean;
  italic: boolean;
  strike: boolean;
  /** The colour's id. */
  highlight?: string;
  /** 0 when it is not a heading. */
  heading: number;
  bullets: boolean;
  numbers: boolean;
  task: boolean;
  quote: boolean;
}

export function lookNow(state: EditorState): Now {
  const sel = state.selection.main;
  const line = state.doc.lineAt(sel.from);
  const lead = LINE_LEAD.exec(line.text)![0];
  const list = /(?:^|\s|>)(?:([-*+])|\d+[.)])\s+(\[.\]\s+)?/.exec(lead);
  const all = pieces(state, sel.from, sel.to);
  const spans = all.map((p) => [p.text, Math.max(0, Math.min(p.text.length, sel.from - p.from)), Math.max(0, Math.min(p.text.length, sel.to - p.from))] as const).filter(([t, a, b]) => sel.empty || t.slice(a, b).trim());
  const marks: Partial<Record<MarkKind, MarkValue>> = {};
  for (const kind of KINDS) {
    const values = spans.slice(0, 200).map(([t, a, b]) => markOver(t, a, b, kind));
    if (values.length && values.every((v) => v !== undefined && v === values[0])) marks[kind] = values[0];
  }
  const look: TextStyle = {};
  spans.slice(0, 200).forEach(([t, a, b], i) => {
    const one = lookAt(t, a, b);
    if (i === 0) Object.assign(look, one);
    else for (const k of Object.keys(look) as (keyof TextStyle)[]) if (one[k] !== look[k]) delete look[k];
  });
  const next = state.field(pendingField, false);
  if (next) {
    Object.assign(marks, next.marks);
    Object.assign(look, next.look);
  }
  return {
    ...look,
    bold: !!marks.bold,
    italic: !!marks.italic,
    strike: !!marks.strike,
    highlight: marks.highlight,
    heading: /(#{1,6})\s+(?:\[!.*)?$/.exec(lead)?.[1].length ?? 0,
    bullets: !!list?.[1] && !list[2],
    numbers: !!list && !list[1] && !list[2],
    task: !!list?.[2],
    quote: /^\s*>/.test(lead) && !/\[!/.test(lead),
  };
}

// ── Commands ──

/** Bold, italic, struck out: on, or off when all of the words have it. */
export function toggleKind(view: EditorView, kind: MarkKind, value = kind === 'highlight' ? 'yellow' : 'on'): boolean {
  const is = lookNow(view.state)[kind];
  return setKind(view, kind, is ? undefined : value);
}

export function setKind(view: EditorView, kind: MarkKind, value: MarkValue): boolean {
  const fn: Edit = (t, a, b) => markLine(t, a, b, kind, value);
  if (view.state.selection.ranges.some((r) => !r.empty)) return edit(view, fn);
  // In marked words with nothing chosen, taking a highlight off takes all of it.
  const word = wordRound(view.state);
  if (word) return edit(view, fn, false, word);
  return wear(view, (p) => ({ ...p, marks: { ...p.marks, [kind]: value } }));
}

/** Colour, size, font, underline. `undefined` takes one off. */
export function setLook(view: EditorView, look: { [K in keyof RunStyle]?: RunStyle[K] | undefined }): boolean {
  const fn: Edit = (t, a, b) => styleLine(t, a, b, look);
  if (view.state.selection.ranges.some((r) => !r.empty)) return edit(view, fn);
  const word = wordRound(view.state);
  if (word) return edit(view, fn, false, word);
  return wear(view, (p) => ({ ...p, look: { ...p.look, ...look } }));
}
export const toggleUnderline = (view: EditorView) => setLook(view, { under: lookNow(view.state).under ? undefined : true });

/** Where the lines stand, the room between them, the colour behind them. */
export const setLines = (view: EditorView, look: { [K in keyof LineStyle]?: LineStyle[K] | undefined }): boolean => edit(view, (t, a, b) => styleLine(t, a, b, look), true);
export const alignLines = (view: EditorView, align: Align): boolean => {
  const now = lookNow(view.state).align ?? 'left';
  return setLines(view, { align: align === 'left' || now === align ? undefined : align });
};

const NO_LOOK = { color: undefined, fill: undefined, size: undefined, font: undefined, under: undefined } as const;
const HEAD = /^(\s*(?:>\s?)*(?:[-*+]\s+|\d+[.)]\s+)?(?:\[.\]\s+)?)#{1,6}\s+/;

/** Plain words again: every mark and look off what is chosen; of a whole line (or with nothing chosen), its heading and
 *  where it stands too. */
export function clearLooks(view: EditorView): boolean {
  if (view.state.field(pendingField, false)) view.dispatch({ effects: setPending.of(null) });
  const none = view.state.selection.ranges.every((r) => r.empty);
  return edit(view, (t, a, b) => {
    const lead = LINE_LEAD.exec(t)![0].length;
    const shown = (x: number, y: number) => !/[^\s*_~=<>]/.test(t.slice(x, y).replace(/<[^<>]*>/g, ''));
    const all = none || (shown(lead, Math.max(lead, a)) && shown(b, t.length));
    let r = plainWords(t, none ? 0 : a, none ? t.length : b, (x, m, n) => styleLine(x, m, n, all ? { ...NO_LOOK, align: undefined, lead: undefined, shade: undefined } : NO_LOOK));
    const head = all && HEAD.exec(r.text);
    if (head) {
      const cut = head[0].length - head[1].length;
      r = { text: head[1] + r.text.slice(head[0].length), from: Math.max(head[1].length, r.from - cut), to: Math.max(head[1].length, r.to - cut) };
    }
    if (none) r = { ...r, from: Math.min(r.text.length, Math.max(0, r.from)), to: r.from };
    return r;
  }, true);
}

// ── Ready styles ──

export type LineKind = 'body' | 'title' | 'heading' | 'subheading' | 'quote' | 'small';
export const LINE_KINDS: { id: LineKind; name: string; level: number }[] = [
  { id: 'body', name: 'Body text', level: 0 },
  { id: 'title', name: 'Title', level: 1 },
  { id: 'heading', name: 'Heading', level: 2 },
  { id: 'subheading', name: 'Small heading', level: 3 },
  { id: 'quote', name: 'Quote', level: 0 },
  { id: 'small', name: 'Small print', level: 0 },
];
export const SMALL_PRINT = 13;

export function kindNow(now: Now): LineKind | null {
  if (now.heading) return now.heading === 1 ? 'title' : now.heading === 2 ? 'heading' : now.heading === 3 ? 'subheading' : null;
  if (now.quote) return 'quote';
  return now.size === SMALL_PRINT ? 'small' : 'body';
}

/** The lines made a title, a heading, a quote, small print, or plain words. */
export function setLineKind(view: EditorView, kind: LineKind): boolean {
  const level = LINE_KINDS.find((k) => k.id === kind)!.level;
  return edit(view, (t, a, b) => {
    const m = /^(\s*(?:>\s?)*)((?:[-*+]\s+|\d+[.)]\s+)?(?:\[.\]\s+)?)(?:#{1,6}\s+)?/.exec(t)!;
    const quoted = kind === 'quote' ? '> ' : m[1].replace(/>\s?/g, '');
    const lead = quoted + (kind === 'quote' || kind === 'small' || kind === 'body' ? m[2] : '') + (level ? `${'#'.repeat(level)} ` : '');
    const by = lead.length - m[0].length;
    let r: StyledLine = { text: lead + t.slice(m[0].length), from: Math.max(lead.length, a + by), to: Math.max(lead.length, b + by) };
    const small = lookAt(r.text, lead.length, r.text.length).size === SMALL_PRINT;
    if (kind === 'small' || small) {
      const all = styleLine(r.text, 0, r.text.length, { size: kind === 'small' ? SMALL_PRINT : undefined });
      r = { text: all.text, from: Math.min(all.text.length, all.from + Math.max(0, r.from - lead.length)), to: Math.min(all.text.length, all.from + Math.max(0, r.to - lead.length)) };
    }
    return r;
  }, true);
}

// ── The last colours used, for one press and one key ──

const recall = (key: string, or: string): string => {
  try {
    return localStorage.getItem(key) ?? or;
  } catch {
    return or;
  }
};
const LAST_TEXT = 'n-last-text-colour';
const LAST_HIGH = 'n-last-highlight';
export const lastTextColour = (): string => recall(LAST_TEXT, '#b3261e');
export const lastHighlight = (): string => recall(LAST_HIGH, 'yellow');
const remember = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Not kept: the next one starts from the usual colour.
  }
};

export function colourText(view: EditorView, hex: string | undefined): boolean {
  if (hex) remember(LAST_TEXT, hex);
  return setLook(view, { color: hex });
}
/** The last colour again; on words that have it already, off. */
export function colourAgain(view: EditorView): boolean {
  const last = lastTextColour();
  return setLook(view, { color: lookNow(view.state).color === last ? undefined : last });
}
export function highlightWith(view: EditorView, colour: string | undefined): boolean {
  if (colour) remember(LAST_HIGH, colour);
  return setKind(view, 'highlight', colour);
}
export function highlightAgain(view: EditorView): boolean {
  const last = lastHighlight();
  return setKind(view, 'highlight', lookNow(view.state).highlight === last ? undefined : last);
}

// ── A look carried from one place to another ──

interface Carried {
  now: Now;
  /** Stays on for more than one place. */
  keep: boolean;
}
let carried: Carried | null = null;
const carry = StateEffect.define<boolean>();
export const carrying = (): Carried | null => carried;

export function pickUpLook(view: EditorView, keep = false): boolean {
  carried = carried && !keep ? null : { now: lookNow(view.state), keep };
  view.dispatch({ effects: carry.of(!!carried) });
  tellTools();
  return true;
}
function putDown(view: EditorView): void {
  carried = null;
  view.dispatch({ effects: carry.of(false) });
  tellTools();
}

function putLook(view: EditorView, now: Now): boolean {
  const over = view.state.selection.main.empty ? view.state.wordAt(view.state.selection.main.head) : undefined;
  if (view.state.selection.main.empty && !over) return false;
  const did = edit(view, (t, a, b) => {
    let r = styleLine(t, a, b, { color: now.color, fill: now.fill, size: now.size, font: now.font, under: now.under });
    for (const kind of KINDS) r = markLine(r.text, r.from, r.to, kind, kind === 'highlight' ? now.highlight : now[kind] ? 'on' : undefined);
    return r;
  }, false, over ?? undefined);
  // A heading's look is the heading; and lines chosen whole stand as that one did.
  const sel = view.state.selection.main;
  const line = view.state.doc.lineAt(sel.from);
  const whole = !sel.empty && sel.from <= line.from + LINE_LEAD.exec(line.text)![0].length + 60 && sel.to >= line.to - 8;
  if (now.heading || whole) {
    const kind = kindNow(now);
    if (now.heading && kind) setLineKind(view, kind);
    if (whole) setLines(view, { align: now.align, lead: now.lead });
  }
  return did;
}

const carryField = StateField.define<boolean>({
  create: () => false,
  update: (v, tr) => tr.effects.reduce((x, e) => (e.is(carry) ? e.value : x), v),
  provide: (f) => EditorView.contentAttributes.compute([f], (s): Record<string, string> => (s.field(f) ? { 'data-carrying': '' } : {})),
});
export const carriesLooks = [
  carryField,
  ViewPlugin.fromClass(
    class {
      constructor(readonly view: EditorView) {
        view.contentDOM.addEventListener('mouseup', this.up);
        view.contentDOM.addEventListener('keydown', this.key, true);
      }
      up = () => {
        if (!carried) return;
        const { now, keep } = carried;
        setTimeout(() => {
          if (putLook(this.view, now) && !keep) putDown(this.view);
        }, 0);
      };
      key = (e: KeyboardEvent) => {
        if (e.key !== 'Escape' || !carried) return;
        e.stopPropagation();
        e.preventDefault();
        putDown(this.view);
      };
      destroy() {
        this.view.contentDOM.removeEventListener('mouseup', this.up);
        this.view.contentDOM.removeEventListener('keydown', this.key, true);
      }
    },
  ),
];

// ── Size and spacing ──

export const WORD_SIZES = [11, 12, 13, 14, 15, 16, 17, 18, 20, 22, 24, 28, 32, 36, 42, 48, 60, 72];
export const LEADS: { id: string; name: string; lead: number | undefined }[] = [
  { id: 'usual', name: 'As usual', lead: undefined },
  { id: 'close', name: 'Close', lead: 1.2 },
  { id: 'half', name: 'One and a half', lead: 2 },
  { id: 'double', name: 'Double', lead: 2.6 },
];

/** The size and the letters the words chosen are drawn in, as the page has them. */
export function drawnNow(view: EditorView): { size: number; font: string } {
  const at = view.state.selection.main;
  let node: Node | null = null;
  try {
    node = view.domAtPos(at.empty ? at.head : at.from + 1).node;
  } catch {
    // Not on the page just now: the note's own.
  }
  const el = (node instanceof Element ? node : node?.parentElement) ?? view.contentDOM;
  const css = getComputedStyle(view.contentDOM.contains(el) ? el : view.contentDOM);
  return { size: Math.round(parseFloat(css.fontSize)), font: css.fontFamily.split(',')[0].replace(/["']/g, '').trim() };
}

export function stepWords(view: EditorView, by: 1 | -1): boolean {
  const now = lookNow(view.state).size ?? drawnNow(view).size;
  const next = by > 0 ? WORD_SIZES.find((n) => n > now) : WORD_SIZES.findLast((n) => n < now);
  return next ? setLook(view, { size: next }) : false;
}
