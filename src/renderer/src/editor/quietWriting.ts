// The page gets quieter as you write: once somebody is properly writing, what lies around the words eases back (the
// contents, the tools, what is beside the note, the other lines), and all of it is there again the moment they stop, move
// the pointer or press anything that isn't writing. Never for a word put right here and there, and never another sheet
// they may be writing from. What eases back is said in one place, desk/css/part-h.css, by data-hush.

import { RangeSetBuilder, type Extension } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { focusBlockOf } from './focusWriting';

/** This many letters in one go is writing. */
export const RUN = 36;
/** A longer gap than this and the count starts again. */
export const GAP = 1800;
/** Everything is back this long after the last letter. */
export const REST = 2200;
/** The pointer has to mean it: a knock on the desk is not a move. */
const MOVED = 8;
const BACK = 320;

const lit = Decoration.line({ class: 'cm-quiet-on' });

function litLines(view: EditorView): DecorationSet {
  const { doc, selection } = view.state;
  const at = doc.lineAt(selection.main.head).number;
  const from = Math.max(1, at - 200);
  const lines: string[] = [];
  for (let n = from; n <= Math.min(doc.lines, at + 200); n++) lines.push(doc.line(n).text);
  const [a, b] = focusBlockOf(lines, at - from);
  const out = new RangeSetBuilder<Decoration>();
  for (let n = a + from; n <= b + from; n++) out.add(doc.line(n).from, doc.line(n).from, lit);
  return out.finish();
}

/** What lies around the page. The mark goes on these and on the page being written, never on the whole window: the folded
 *  pages behind are not being drawn, and would all be worked out again for nothing. */
const AROUND = '.d-band, .d-contents, .nb-strip, .d-near, .d-line, .d-spine, .d-pile';
let owner: object | null = null;
let gone: ReturnType<typeof setTimeout> | undefined;
let marked: HTMLElement[] = [];
const mark = (as: 'on' | 'back') => { for (const el of marked) el.dataset.hush = as; };
function clear(): void {
  clearTimeout(gone);
  for (const el of marked) delete el.dataset.hush;
  marked = [];
}
function say(from: HTMLElement | null): void {
  if (from) {
    clear();
    const page = from.closest<HTMLElement>('[data-front]');
    marked = [...document.querySelectorAll<HTMLElement>(AROUND), ...(page ? [page] : [])];
    mark('on');
  } else if (marked.length) {
    mark('back');
    clearTimeout(gone);
    gone = setTimeout(clear, BACK);
  }
}

const plugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet = Decoration.none;
    private on = false;
    private run = 0;
    private last = 0;
    private timer: ReturnType<typeof setTimeout> | undefined;
    private at: { x: number; y: number } | null = null;
    private heard = new AbortController();
    constructor(_: EditorView) {
      const { signal } = this.heard;
      const stop = () => this.stop();
      window.addEventListener('pointermove', (e) => {
        this.at ??= { x: e.clientX, y: e.clientY };
        if (this.on && Math.hypot(e.clientX - this.at.x, e.clientY - this.at.y) > MOVED) stop();
      }, { signal, passive: true });
      for (const name of ['pointerdown', 'wheel', 'blur'] as const) window.addEventListener(name, stop, { signal, capture: true, passive: true });
      window.addEventListener('keydown', (e) => (e.key === 'Escape' || e.ctrlKey || e.metaKey || (e.altKey && e.key !== 'AltGraph')) && !e.getModifierState('AltGraph') && stop(), { signal, capture: true });
    }
    private stop(): void {
      this.run = 0;
      if (!this.on) return;
      this.on = false;
      clearTimeout(this.timer);
      if (owner === this) say(null), (owner = null);
      // Which lines were lit stays marked: they would dim for a moment as the rest comes back. It shows only by data-hush.
    }
    update(u: ViewUpdate): void {
      const typed = u.transactions.some((t) => t.isUserEvent('input.type') || t.isUserEvent('delete.backward'));
      if (typed) {
        const now = Date.now();
        this.run = now - this.last > GAP ? 1 : this.run + 1;
        this.last = now;
        if (!this.on && this.run >= RUN && u.view.hasFocus) {
          this.on = true;
          this.at = null;
          owner = this;
          say(u.view.dom);
        }
        if (this.on) {
          clearTimeout(this.timer);
          this.timer = setTimeout(() => this.stop(), REST);
        }
      }
      if (this.on && (u.docChanged || u.selectionSet || typed)) this.decorations = litLines(u.view);
      else if (u.docChanged) this.decorations = this.decorations.map(u.changes);
      if (u.focusChanged && !u.view.hasFocus) this.stop();
    }
    destroy(): void {
      this.heard.abort();
      clearTimeout(this.timer);
      if (owner === this) say(null), (owner = null);
    }
  },
  { decorations: (p) => p.decorations },
);

export const quietWritingExtension = (on: boolean): Extension => (on ? plugin : []);
