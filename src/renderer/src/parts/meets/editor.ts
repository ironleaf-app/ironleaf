// The word in a meeting's line that isn't what was settled, underlined where it stands, with the day it was settled after it.

import { RangeSet, StateEffect, StateField, type Extension, type Range, type Text } from '@codemirror/state';
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view';
import type { Against } from '../../../../shared/meets/against';
import { takenBack } from '../../../../shared/meets/undone';
import { lineOn } from '../../editor/onPage';
import { alsoInBoxes } from '../../editor/within';
import { editorFor } from '../../state/layout';
import { toast } from '../../state/store';
import { wordsOf } from '../story/where';
import type { EditorPlace, NotePlace } from '../types';

const set = StateEffect.define<readonly Against[]>();

class Settled extends WidgetType {
  constructor(readonly words: string) {
    super();
  }
  override eq(other: Settled): boolean {
    return other.words === this.words;
  }
  toDOM(): HTMLElement {
    const s = document.createElement('span');
    s.className = 'x-against-day';
    s.textContent = this.words;
    return s;
  }
}
const day = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });

function draw(doc: Text, of: readonly Against[]): DecorationSet {
  const marks: Range<Decoration>[] = [];
  const told = new Set<number>();
  for (const a of of) {
    if (a.line >= doc.lines) continue;
    const line = doc.line(a.line + 1);
    const at = a.now ? line.text.toLowerCase().indexOf(a.now.toLowerCase()) : -1;
    const [from, to] = at >= 0 ? [line.from + at, line.from + at + a.now.length] : [line.from + (/^\s*(?:[-*+]|\d+[.)])?\s*(?:\[.\]\s+)?/.exec(line.text)?.[0].length ?? 0), line.to];
    if (from < to) marks.push(Decoration.mark({ class: 'x-against' }).range(from, to));
    if (!told.has(a.line)) marks.push(Decoration.widget({ widget: new Settled(`settled otherwise on ${day(a.decision.day)}`), side: 1 }).range(line.to));
    told.add(a.line);
  }
  return RangeSet.of(marks, true);
}
const field = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(was, tr) {
    const now = tr.effects.find((e) => e.is(set));
    return now ? draw(tr.state.doc, now.value as readonly Against[]) : tr.docChanged ? was.map(tr.changes) : was;
  },
  provide: (f) => EditorView.decorations.from(f),
});


/** What the clock says after a line of the agenda, and what can be pressed there. */
export interface ClockLine { line: number; words: string; is: string; title?: string; press?: { label: string; title: string; run(): void } }
const setClock = StateEffect.define<readonly ClockLine[]>();
class Minutes extends WidgetType {
  constructor(readonly of: ClockLine) {
    super();
  }
  override eq({ of }: Minutes): boolean {
    return of.words === this.of.words && of.is === this.of.is && of.title === this.of.title && of.press?.label === this.of.press?.label && of.line === this.of.line;
  }
  toDOM(): HTMLElement {
    const s = document.createElement('span');
    s.className = 'x-clock';
    s.dataset.is = this.of.is;
    const said = s.appendChild(document.createElement('span'));
    said.textContent = this.of.words;
    if (this.of.title) said.title = this.of.title;
    const { press } = this.of;
    if (press) {
      const b = s.appendChild(document.createElement('button'));
      b.type = 'button';
      b.textContent = press.label;
      b.title = press.title;
      // The caret stays where it was.
      b.onmousedown = (e) => e.preventDefault();
      b.onclick = () => press.run();
    }
    return s;
  }
  override ignoreEvent(): boolean {
    return true;
  }
}
const clockField = StateField.define<{ of: readonly ClockLine[]; at: DecorationSet }>({
  create: () => ({ of: [], at: Decoration.none }),
  update(was, tr) {
    const now = tr.effects.find((e) => e.is(setClock))?.value as readonly ClockLine[] | undefined;
    if (now) return { of: now, at: RangeSet.of(now.filter((c) => c.line < tr.state.doc.lines).map((c) => Decoration.widget({ widget: new Minutes(c), side: 1 }).range(tr.state.doc.line(c.line + 1).to)), true) };
    return tr.docChanged ? { of: was.of, at: was.at.map(tr.changes) } : was;
  },
  provide: (f) => EditorView.decorations.from(f, (v) => v.at),
});
export function markClock(view: EditorView, of: readonly ClockLine[]): void {
  const now = view.state.field(clockField, false);
  if (now && (now.of.length || of.length)) view.dispatch({ effects: setClock.of(of) });
}

export const meetsEditor = (_at: EditorPlace): Extension => [field, clockField, alsoInBoxes.of((s) => s.field(field)), alsoInBoxes.of((s) => s.field(clockField).at)];
export function markAgainst(view: EditorView, of: readonly Against[]): void {
  const now = view.state.field(field, false);
  if (now && (now.size || of.length)) view.dispatch({ effects: set.of(of) });
}

/** How long what stands over a note may take to come or go once its words have changed. */
const SETTLES = 1500;
/** A line held where it is on the screen while something changes the note and what stands over it comes or goes: a first
 *  decision written down takes away all there was to get ready. Let go as soon as the page is touched. */
export function holding(view: EditorView | null | undefined, line: number, change: () => void): void {
  if (!view || line >= view.state.doc.lines) return change();
  const words = view.state.doc.line(line + 1).text;
  const topOf = (n: number): number => lineOn(view, view.state.doc.line(n + 1).from).top;
  const was = topOf(line);
  change();
  let doc = null as typeof view.state.doc | null;
  let at = line;
  let box: HTMLElement | null = view.scrollDOM;
  while (box && !(box.scrollHeight > box.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
  if (!box) return;
  const page = box;
  const off = new AbortController();
  for (const what of ['wheel', 'keydown', 'pointerdown'] as const) window.addEventListener(what, () => off.abort(), { capture: true, passive: true, signal: off.signal });
  const until = performance.now() + SETTLES;
  const look = () => {
    if (off.signal.aborted || !view.dom.isConnected) return;
    if (doc !== view.state.doc) {
      doc = view.state.doc;
      // It may have moved a few lines: the nearest that says the same.
      at = -1;
      for (let n = 0; n < doc.lines; n++) if (doc.line(n + 1).text === words && (at < 0 || Math.abs(n - line) < Math.abs(at - line))) at = n;
    }
    const by = at < 0 ? 0 : topOf(at) - was;
    if (Math.abs(by) > 1) page.scrollTop += by;
    if (performance.now() < until) requestAnimationFrame(look); else off.abort();
  };
  requestAnimationFrame(look);
}

/** Undo of one press in a note that is open: only what the press wrote goes, not the words written since. */
export function takeBack(at: NotePlace, was: string, next: string, line?: number): void {
  const back = takenBack(wordsOf(at), was, next);
  if (back === null) return void toast('Those words have been changed since, so they were left as they are.');
  if (line === undefined) at.change(back);
  else holding(editorFor(at.tabId)?.view(), line, () => at.change(back));
}
