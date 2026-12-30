// One box of a free page (editor/freeDesk.ts): words at a place of their own, in an editor with everything the page's own
// has. A coloured bar along its top moves it, the grip at its right edge makes it wider.

import { findNext, findPrevious } from '@codemirror/search';
import { redo, undo } from '@codemirror/commands';
import { Annotation, EditorState, Prec, RangeSet, StateEffect, StateField, Transaction, type Extension, type Range, type StateCommand } from '@codemirror/state';
import { Decoration, EditorView, keymap, type DecorationSet } from '@codemirror/view';
import { NARROWEST, placed, type Box } from '../../../shared/free-page';
import { openFind } from './findBar';
import { changesBetween } from './propsGuard';
import { settled } from './quiet';

/** A change that came from the note, on its way into a box. */
const fromNote = Annotation.define<boolean>();

/** What Find found in a box, and the one it is on. */
export const foundHere = StateEffect.define<{ all: { from: number; to: number }[]; on: number }>();
const found = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(was, tr) {
    for (const e of tr.effects) {
      if (!e.is(foundHere)) continue;
      const marks: Range<Decoration>[] = e.value.all.filter((m) => m.to > m.from).map((m) => Decoration.mark({ class: `cm-searchMatch${m.from === e.value.on ? ' cm-searchMatch-selected' : ''}` }).range(m.from, m.to));
      return Decoration.set(marks, true);
    }
    return was.map(tr.changes);
  },
  provide: (f) => EditorView.decorations.from(f),
});

/** What is marked in a box's words by what works on the whole note (within.ts). */
export const markedHere = StateEffect.define<DecorationSet>();
const marked = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update: (was, tr) => tr.effects.find((e) => e.is(markedHere))?.value ?? was.map(tr.changes),
  provide: (f) => EditorView.decorations.from(f),
});

/** What a box asks of the page it is on. */
export interface BoxPage {
  note: EditorView;
  extensions(box: FreeBox): Extension;
  back(what: StateCommand): boolean;
  typed(box: FreeBox, userEvent: string): void;
  moved(): void;
  caret(box: FreeBox): void;
  entered(box: FreeBox): void;
  hold(box: FreeBox, e: PointerEvent, how: 'move' | 'width'): void;
  nudge(box: FreeBox, by: Partial<Pick<Box, 'left' | 'top' | 'width'>>): void;
  remove(box: FreeBox): void;
  menu(box: FreeBox, at: HTMLElement | { clientX: number; clientY: number }): void;
  paste(beside: FreeBox | null, e: ClipboardEvent): void;
}

const make = (tag: string, cls: string): HTMLElement => {
  const el = document.createElement(tag);
  el.className = cls;
  return el;
};

export class FreeBox {
  readonly dom = make('div', 'fp-box');
  readonly bar = make('button', 'fp-bar') as HTMLButtonElement;
  readonly view: EditorView;
  /** Pictures on their way into it: it isn't empty, whatever it says. */
  waiting = 0;
  /** The boxes it lay over when it was last gone into: they were put there on purpose. */
  over: ReadonlySet<FreeBox> = new Set();
  private at: Box;

  constructor(private readonly page: BoxPage, box: Box, canEdit: boolean) {
    this.at = box;
    this.dom.setAttribute('role', 'group');
    this.dom.setAttribute('aria-label', 'Box');
    this.view = new EditorView({
      state: EditorState.create({ doc: box.text, extensions: [Prec.highest(this.keys()), found, marked, page.extensions(this), this.listens()] }),
      parent: this.dom,
    });
    this.view.contentDOM.setAttribute('aria-label', 'Words in this box');
    if (canEdit) this.hands();
    this.stand();
  }
  destroy(): void {
    this.view.destroy();
    this.dom.remove();
  }

  /** The box as it is written: where it stands, and its words. */
  get box(): Box {
    return { ...this.at, text: this.view.state.doc.toString() };
  }
  get blank(): boolean {
    return !this.waiting && !this.view.state.doc.toString().trim();
  }
  get height(): number {
    return this.dom.offsetHeight;
  }
  get foot(): number {
    return this.at.top + this.height;
  }
  get place(): Omit<Box, 'text'> {
    return this.at;
  }
  set place(to: Omit<Box, 'text'>) {
    this.at = placed({ ...to, text: '' });
    this.stand();
  }
  private stand(): void {
    const { left, top, width } = this.at;
    this.dom.style.setProperty('--left', `${left}px`);
    this.dom.style.setProperty('--top', `${top}px`);
    this.dom.style.setProperty('--wide', `${width}px`);
  }
  /** The marks of the whole note that stand in its words. */
  mark(all: DecorationSet): void {
    if (!RangeSet.eq([this.view.state.field(marked)], [all])) this.view.dispatch({ effects: markedHere.of(all) });
  }
  /** The note says something else of it now. */
  take(box: Box): void {
    if (box.left !== this.at.left || box.top !== this.at.top || box.width !== this.at.width) this.place = box;
    const changes = changesBetween(this.view.state.doc.toString(), box.text);
    if (changes.length) this.view.dispatch({ changes, annotations: [fromNote.of(true), settled.of(true), Transaction.remote.of(true)] });
  }
  /** Into its words: at their end, or at one of them. */
  enter(at = this.view.state.doc.length, head = at): void {
    const { length } = this.view.state.doc;
    this.view.focus();
    this.view.dispatch({ selection: { anchor: Math.min(at, length), head: Math.min(head, length) }, scrollIntoView: true });
  }

  private hands(): void {
    const { bar, dom, page } = this;
    bar.type = 'button';
    bar.title = 'Drag to move. Right click for more';
    bar.setAttribute('aria-label', 'Move this box. The arrows move it, Shift and an arrow make it wider or narrower, Enter writes in it, Delete takes it away');
    bar.addEventListener('pointerdown', (e) => e.button === 0 && page.hold(this, e, 'move'));
    bar.addEventListener('keydown', (e) => this.barKey(e));
    for (const kind of ['copy', 'cut'] as const) bar.addEventListener(kind, (e) => this.clip(kind, e));
    bar.addEventListener('paste', (e) => page.paste(this, e));
    bar.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      page.menu(this, e.clientX || e.clientY ? e : bar);
    });
    const grip = make('span', 'fp-grip');
    grip.title = 'Drag to make it wider or narrower';
    grip.setAttribute('aria-hidden', 'true');
    grip.addEventListener('pointerdown', (e) => e.button === 0 && page.hold(this, e, 'width'));
    dom.prepend(bar);
    dom.append(grip);
    dom.addEventListener('focusin', () => page.entered(this));
    // The frame round the words belongs to them.
    dom.addEventListener('mousedown', (e) => {
      if (e.target !== dom || e.button !== 0) return;
      e.preventDefault();
      this.enter(this.view.posAtCoords({ x: e.clientX, y: e.clientY }, false));
    });
  }
  private barKey(e: KeyboardEvent): void {
    const { page } = this;
    const mod = e.ctrlKey || e.metaKey;
    const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (way && !mod && !e.altKey) {
      const by = 8;
      if (e.shiftKey) {
        if (way[0]) page.nudge(this, { width: Math.max(NARROWEST, this.at.width + way[0] * by) });
      } else page.nudge(this, { left: this.at.left + way[0] * by, top: this.at.top + way[1] * by });
    } else if (mod && /^[zy]$/i.test(e.key)) page.back(e.key.toLowerCase() === 'y' || e.shiftKey ? redo : undo);
    else if (e.key === 'Enter' || e.key === 'F2' || e.key === 'Escape') this.enter();
    else if (e.key === 'Delete' || e.key === 'Backspace') page.remove(this);
    else return;
    e.preventDefault();
    e.stopPropagation();
  }
  private clip(kind: 'copy' | 'cut', e: ClipboardEvent): void {
    if (!e.clipboardData) return;
    e.preventDefault();
    e.stopPropagation();
    e.clipboardData.setData('text/plain', this.box.text);
    if (kind === 'cut') this.page.remove(this);
  }

  private keys(): Extension {
    const { page } = this;
    const step = (what: StateCommand) => () => page.back(what);
    return keymap.of([
      { key: 'Mod-z', run: step(undo), preventDefault: true },
      { key: 'Mod-y', run: step(redo), preventDefault: true },
      { key: 'Mod-Shift-z', run: step(redo), preventDefault: true },
      { key: 'Mod-f', run: () => openFind(page.note), preventDefault: true },
      { key: 'Mod-g', run: () => findNext(page.note), shift: () => findPrevious(page.note), preventDefault: true },
      { key: 'F3', run: () => findNext(page.note), shift: () => findPrevious(page.note), preventDefault: true },
    ]);
  }
  /** After everything else of the editor's has had the key: a list to choose from, the bar over chosen words. */
  private listens(): Extension {
    return [
      keymap.of([{ key: 'Escape', run: () => (this.bar.isConnected && this.bar.focus(), true) }]),
      EditorView.updateListener.of((u) => {
        if (u.docChanged && !u.transactions.some((tr) => tr.annotation(fromNote))) this.page.typed(this, u.transactions.map((tr) => tr.annotation(Transaction.userEvent)).find(Boolean) ?? 'input');
        else if (u.selectionSet && u.view.hasFocus) this.page.caret(this);
        if (u.geometryChanged) this.page.moved();
      }),
    ];
  }
}
