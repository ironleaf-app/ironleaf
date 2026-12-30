// SPDX-License-Identifier: AGPL-3.0-or-later
// A page laid out freely, worked on by hand. A press anywhere on it starts a box there; each box is a small editor with
// the page's own tools (freeBox.ts). As with a table's cells, what is typed goes straight into the note's Markdown, so
// Undo, saving and other windows see an ordinary change to an ordinary note. How a page is written: shared/free-page.ts.

import { redo, undo } from '@codemirror/commands';
import { getSearchQuery, searchPanelOpen } from '@codemirror/search';
import { RangeSet, StateField, type EditorState, type Extension, type Range, type StateCommand, type Text } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { closeFree, FIRST, halved, inOrder, openFree, TOP, type Box, type Read } from '../../../shared/free-page';
import { openMenu } from '../components/Menu';
import { flash } from './flash';
import { foundHere, FreeBox, type BoxPage } from './freeBox';
import { refreshPreview } from './live-preview';
import { toolsOn } from './nowEditing';
import { changesBetween } from './propsGuard';
import { settled } from './quiet';
import type { EditorHost } from './setup';
import { propertiesHidden } from './suggestions';
import { alsoInBoxes } from './within';

/** As near as this to another box's edge, a box being moved stands in line with it. */
const IN_LINE = 6;
/** Room left between a box and the one that made way for it. */
const APART = 14;
/** A box begun by a press is no wider than reads well. */
const WIDE = 560;

export interface FreeHost {
  host: EditorHost;
  /** What the editor of a box is made of. */
  inBox(host: EditorHost, canEdit: boolean): Extension;
}

/** Told to the note's editor when a box has moved or grown: what lies on them goes with them. */
export const BOXES = 'fp-boxes';
const desks = new WeakMap<EditorView, FreeDesk>();
/** Where the person was, for a page that is made again under their hands: in a box, or in one with nothing in it yet. */
type Was = { i: number; at: number } | { begun: Omit<Box, 'text'> };
const kept = new WeakMap<EditorView, Was>();
/** The free page an editor is showing, when it is one. */
export const freeOn = (view: EditorView | null | undefined): FreeDesk | undefined => (view ? desks.get(view) : undefined);
/** The words a tool or a command works on: on a free page, those of the box last written in. */
export const wordsIn = (view: EditorView): EditorView => freeOn(view)?.typing ?? view;

/** Pressing one of these is still working on the box. */
const TOOLS = '.n-tools, .n-drop, .d-menu, .modal, .cm-tooltip, .cm-panels, [popover]';

type Place = Omit<Box, 'text'>;
interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export class FreeDesk implements BoxPage {
  readonly dom = document.createElement('div');
  /** Every box on the page, and those of them that are in the file, in its order. */
  private boxes: FreeBox[] = [];
  private written: FreeBox[] = [];
  private active: FreeBox | null = null;
  private readonly hint = document.createElement('p');
  private readonly sizes = new ResizeObserver(() => this.fit());
  /** Its own change is on its way into the note. */
  private mine = false;
  private readonly off: () => void;

  constructor(readonly note: EditorView, readonly made: FreeHost) {
    const { dom, hint } = this;
    dom.className = 'fp-paper';
    dom.tabIndex = -1;
    dom.setAttribute('role', 'group');
    dom.setAttribute('aria-label', 'Free page');
    hint.className = 'fp-hint';
    hint.textContent = 'Click anywhere and type.';
    dom.append(hint);
    dom.addEventListener('mousedown', (e) => this.press(e));
    dom.addEventListener('keydown', (e) => this.key(e));
    dom.addEventListener('paste', (e) => e.target === dom && this.paste(null, e));
    dom.addEventListener('dragover', (e) => this.onPaper(e) && !this.fixed && e.preventDefault());
    dom.addEventListener('drop', (e) => this.dropped(e));
    const look = (e: FocusEvent) => this.looked(e.target as HTMLElement);
    document.addEventListener('focusin', look);
    this.off = () => document.removeEventListener('focusin', look);
    this.sizes.observe(note.scrollDOM);
    this.sizes.observe(note.contentDOM);
    desks.set(note, this);
    this.take();
    const was = kept.get(note);
    kept.delete(note);
    // At once, as soon as the page is in its note: a letter typed a frame later has nowhere to go (30 Dec 2026, a new free
    // page just named lost the second letter written on it, or all of them).
    if (was) queueMicrotask(() => (this.dom.isConnected ? this.resume(was) : requestAnimationFrame(() => this.resume(was))));
  }
  destroy(): void {
    const was = this.where();
    if (was) kept.set(this.note, was);
    this.off();
    this.sizes.disconnect();
    for (const b of this.boxes) b.destroy();
    this.boxes = this.written = [];
    this.active = null;
    if (desks.get(this.note) === this) desks.delete(this.note);
    this.tools();
  }
  /** Made again with the settings as they are now. */
  again(): void {
    const was = this.where();
    for (const b of [...this.boxes]) this.drop(b);
    this.written = [];
    this.take();
    if (was) this.resume(was);
  }
  private where(): Was | null {
    const box = this.active;
    if (!box?.view.hasFocus) return null;
    const i = this.written.indexOf(box);
    if (i >= 0) return { i, at: box.view.state.selection.main.head };
    const { text: _none, ...begun } = box.box;
    return { begun };
  }
  private resume(was: Was): void {
    if (desks.get(this.note) !== this) return;
    if ('i' in was) this.written[was.i]?.enter(was.at);
    else if (!this.fixed) this.begin(was.begun);
  }

  private get fixed(): boolean {
    return this.note.state.readOnly;
  }
  private seen: { doc: Text; boxes: Read[] } | null = null;
  private get read(): Read[] {
    const { doc } = this.note.state;
    if (this.seen?.doc !== doc) this.seen = { doc, boxes: openFree(doc.toString()).boxes };
    return this.seen.boxes;
  }
  /** The words the tools work on; none on a page with nothing on it. */
  get typing(): EditorView | null {
    return (this.active ?? this.written[0])?.view ?? null;
  }
  private tools(): void {
    const { tab } = this.made.host;
    if (tab) toolsOn(tab, this.note, this.typing);
  }

  // ── From the note, and back into it ──

  /** The note's words have changed: each box keeps its editor, and only what is different in it changes. */
  take(): void {
    if (this.mine) return;
    const { read } = this;
    const left = new Set(this.boxes);
    const said = new Map(this.boxes.map((b) => [b, b.box.text]));
    const next: (FreeBox | undefined)[] = read.map(() => undefined);
    const find = (is: (b: FreeBox, r: Read, i: number) => boolean) =>
      read.forEach((r, i) => {
        const one = next[i] ? undefined : [...left].find((b) => is(b, r, i));
        if (one) (next[i] = one), left.delete(one);
      });
    const there = (b: FreeBox, r: Read) => b.place.left === r.left && b.place.top === r.top;
    find((b, r) => there(b, r) && said.get(b) === r.text);
    find(there);
    find((b, r) => said.get(b) === r.text);
    if (read.length === this.written.length) find((b, _r, i) => b === this.written[i]);
    // A box begun and not yet written in stays under the hands that began it.
    for (const b of left) if (b !== this.active || !b.blank || this.written.includes(b)) this.drop(b);
    this.written = read.map((r, i) => {
      const has = next[i];
      if (!has) return this.add(r);
      has.take(r);
      return has;
    });
    this.stand();
  }
  /** The page as it stands now, into the note, as one change. */
  private write(userEvent: string, caret?: FreeBox, order = false): void {
    const doc = this.note.state.doc.toString();
    const [props] = halved(doc);
    const full = this.boxes.filter((b) => !b.blank);
    const has = order ? inOrder(full.map((it) => ({ ...it.box, it }))).map((b) => b.it) : [...this.written.filter((b) => full.includes(b)), ...full.filter((b) => !this.written.includes(b))];
    const next = closeFree(props, has.map((b) => b.box));
    const changes = changesBetween(doc, next);
    const { boxes: read } = openFree(next);
    const i = caret ? has.indexOf(caret) : -1;
    const now = this.note.state.selection.main;
    const at = i >= 0 && read[i] ? caret!.view.state.selection.main : null;
    const [anchor, head] = (at ? [read[i].from + at.anchor, read[i].from + at.head] : [now.anchor, now.head]).map((n) => Math.min(next.length, n));
    this.written = has;
    if (!changes.length && anchor === now.anchor && head === now.head) return;
    // Properties that end the file have no line under them until something is written there.
    const bare = !!props && !props.endsWith('\n');
    this.mine = true;
    this.note.dispatch({ changes, selection: { anchor, head }, userEvent: !changes.length ? 'select' : bare ? 'input.properties' : userEvent, annotations: settled.of(true) });
    this.mine = false;
    // Its answers followed a number that was typed, or a box whose own words hold the marks of others is those boxes.
    if (read.length !== has.length || this.note.state.doc.toString() !== next) this.take();
  }
  typed(box: FreeBox, userEvent: string): void {
    if (!this.boxes.includes(box)) return;
    box.dom.toggleAttribute('data-blank', box.blank);
    this.write(userEvent, box, !this.written.includes(box));
    this.stand();
  }
  caret(box: FreeBox): void {
    if (this.written.includes(box)) this.write('select', box);
  }
  /** Undone or put back in the note: the caret goes where that was. */
  back(what: StateCommand): boolean {
    if (what(this.note)) this.enter();
    return true;
  }
  /** Into the words where the note's own caret is, or its chosen words. */
  private enter(): void {
    const { anchor, head } = this.note.state.selection.main;
    const at = this.at(head);
    if (at && head <= at.from + at.box.view.state.doc.length) at.box.enter(Math.max(0, anchor - at.from), head - at.from);
    else this.dom.focus({ preventScroll: true });
  }

  // ── For what works on the note from outside it ──

  /** Where in the note a box's words begin; those of one not yet in it come after everything. */
  private startOf(box: FreeBox): number {
    return this.read[this.written.indexOf(box)]?.from ?? this.note.state.doc.length;
  }
  /** The box a place in the note's words is in, or comes after, and where its words begin. */
  at(pos: number): { box: FreeBox; from: number } | null {
    const i = this.read.findLastIndex((r, n) => r.from <= pos && !!this.written[n]);
    return i < 0 ? null : { box: this.written[i], from: this.read[i].from };
  }
  /** The place in the note's words at a point of the window, over a box. */
  pointed(x: number, y: number): number | null {
    const box = this.written.findLast((b) => b.dom.contains(document.elementFromPoint(x, y)));
    const pos = box?.view.posAtCoords({ x, y }) ?? null;
    return pos === null ? null : this.startOf(box!) + pos;
  }
  /** Brought into sight, as the note's own editor would. */
  into(pos: number, y: 'nearest' | 'start' | 'end' | 'center', yMargin: number): void {
    const at = this.at(pos);
    at?.box.view.dispatch({ effects: EditorView.scrollIntoView(Math.min(pos - at.from, at.box.view.state.doc.length), { y, yMargin }) });
  }
  /** The box a line of the note is in, and the line its words begin on. */
  boxAt(line: number): { box: FreeBox; first: number } | null {
    const { doc } = this.note.state;
    const { read } = this;
    for (let i = read.length - 1; i >= 0; i--) {
      const first = doc.lineAt(Math.min(doc.length, read[i].from)).number - 1;
      if (first <= line && this.written[i]) return { box: this.written[i], first };
    }
    return null;
  }
  /** The box something lies on, by whoever says what lying on it is. */
  under(over: Rect, is: (over: Rect, on: Rect) => boolean): { box: FreeBox; first: number } | null {
    const i = this.written.findLastIndex((b) => is(over, b.dom.getBoundingClientRect()));
    return i < 0 ? null : { box: this.written[i], first: this.note.state.doc.lineAt(this.read[i].from).number - 1 };
  }
  /** To a line of the note, lit for a moment when that is wanted. */
  show(line: number, span?: number, enter = false): void {
    const at = this.boxAt(line);
    if (!at) return;
    const { view } = at.box;
    const { doc } = view.state;
    const n = Math.min(doc.lines, Math.max(1, line - at.first + 1));
    if (enter) at.box.enter(doc.line(n).from);
    view.dispatch({ effects: EditorView.scrollIntoView(doc.line(n).from, { y: 'center' }) });
    if (span !== undefined) flash(view, n - 1, n - 1 + span);
  }
  /** The keys, when the page is given them: into its words when there are none yet. */
  focus(): void {
    if (this.active) this.active.enter(this.active.view.state.selection.main.head);
    else if (!this.written.length && !this.fixed) this.begin(FIRST);
    else this.dom.focus({ preventScroll: true });
  }

  // ── Boxes ──

  private add(at: Box): FreeBox {
    const box = new FreeBox(this, at, !this.fixed);
    this.boxes.push(box);
    this.dom.append(box.dom);
    this.sizes.observe(box.dom);
    return box;
  }
  private drop(box: FreeBox): void {
    this.boxes = this.boxes.filter((b) => b !== box);
    if (this.active === box) this.active = null;
    this.sizes.unobserve(box.dom);
    box.destroy();
  }
  extensions(box: FreeBox): Extension {
    const { host } = this.made;
    // What is still on its way keeps the box it goes into, wherever the person has gone meanwhile.
    const wait = <A extends unknown[], R>(fn: (...a: A) => Promise<R>) => async (...a: A): Promise<R> => {
      box.waiting++;
      try {
        return await fn(...a);
      } finally {
        setTimeout(() => (box.waiting--, this.clear()), 0);
      }
    };
    return this.made.inBox({ ...host, docHead: undefined, foot: undefined, onChange: () => {}, saveFile: wait(host.saveFile), importFiles: wait(host.importFiles), within: { note: this.note, from: () => this.startOf(box), back: (what) => this.back(what) } }, !this.fixed);
  }
  /** Boxes with nothing in them go, all but the one being written in. */
  private clear(): void {
    for (const b of this.boxes) if (b !== this.active && b.blank) this.drop(b);
    this.stand();
  }
  remove(box: FreeBox): void {
    this.drop(box);
    this.write('delete.box');
    this.stand();
    this.dom.focus({ preventScroll: true });
  }
  begin(at: Place): FreeBox {
    const was = this.active;
    const box = this.add({ ...at, text: '' });
    box.dom.toggleAttribute('data-blank', true);
    this.active = box;
    if (was) this.left(was);
    this.clear();
    box.over = new Set(this.lying(box));
    box.enter();
    return box;
  }
  private left(box: FreeBox): void {
    if (!box.blank && this.boxes.includes(box)) this.makeWay(box);
  }

  // ── Where they stand ──

  private lying(box: FreeBox): FreeBox[] {
    const { left, top, width } = box.place;
    const { foot } = box;
    return this.boxes.filter((b) => b !== box && b.place.left < left + width && b.place.left + b.place.width > left && b.place.top < foot && b.foot > top);
  }
  /** A box has grown over what stood under it: that goes down, and what stood under that. What it was put over stays. */
  private makeWay(box: FreeBox): void {
    const moved = new Set<FreeBox>([box]);
    const from: FreeBox[] = [box];
    for (let b = from.shift(); b; b = from.shift()) {
      for (const o of this.lying(b)) {
        if (moved.has(o) || b.over.has(o) || o.place.top < b.place.top) continue;
        o.over = new Set(this.lying(o).filter((x) => x !== b));
        o.place = { ...o.place, top: Math.ceil(b.foot + APART) };
        moved.add(o);
        from.push(o);
      }
    }
    if (moved.size > 1) this.write('input.box', undefined, true);
  }
  /** The paper reaches past its last box and fills the window; what it says when it is bare. */
  private stand(): void {
    this.hint.hidden = this.fixed || this.boxes.length > 0;
    this.tools();
    this.fit();
  }
  private fit(): void {
    const { dom, note } = this;
    if (!dom.isConnected) return;
    note.dom.dispatchEvent(new Event(BOXES));
    const [paper, seen] = [dom.getBoundingClientRect(), note.scrollDOM.getBoundingClientRect()];
    const fill = note.scrollDOM.clientHeight - (paper.top - seen.top + note.scrollDOM.scrollTop);
    const foot = Math.max(0, ...this.boxes.map((b) => b.foot - TOP));
    const right = Math.max(0, ...this.boxes.map((b) => b.place.left + b.dom.offsetWidth));
    const tall = `${Math.max(120, Math.floor(fill), Math.ceil(foot + 160))}px`;
    const wide = `${Math.ceil(right + 30)}px`;
    if (dom.style.minHeight === tall && dom.style.minWidth === wide) return;
    dom.style.minHeight = tall;
    dom.style.minWidth = wide;
    note.requestMeasure();
  }
  moved(): void {
    this.fit();
  }
  /** Where a press on the paper puts a box: its first line is where the press was. */
  private here(x: number, y: number): Place {
    const paper = this.dom.getBoundingClientRect();
    const line = (parseFloat(getComputedStyle(this.dom).fontSize) || 17) * 1.6;
    const left = Math.max(0, x - paper.left);
    const seen = this.note.scrollDOM.getBoundingClientRect().right - paper.left;
    return { left: Math.round(left), top: Math.round(Math.max(TOP, y - paper.top + TOP - line / 2)), width: Math.round(Math.max(240, Math.min(WIDE, seen - left - 48))) };
  }
  /** Under everything else, in line with the page's name. */
  private last(): Place {
    return this.boxes.length ? { ...FIRST, top: Math.ceil(Math.max(...this.boxes.map((b) => b.foot)) + 28) } : FIRST;
  }

  // ── Hands ──

  private onPaper(e: Event): boolean {
    return e.target === this.dom || e.target === this.hint;
  }
  private press(e: MouseEvent): void {
    if (!this.onPaper(e) || e.button !== 0 || this.fixed) return;
    e.preventDefault();
    this.begin(e.target === this.hint ? FIRST : this.here(e.clientX, e.clientY));
  }
  private key(e: KeyboardEvent): void {
    if (e.target !== this.dom) return;
    if ((e.ctrlKey || e.metaKey) && /^[zy]$/i.test(e.key)) this.back(e.key.toLowerCase() === 'y' || e.shiftKey ? redo : undo);
    else if (e.key === 'Enter' && !this.fixed) this.written[0] ? this.written[0].enter(0) : this.begin(FIRST);
    else return;
    e.preventDefault();
    e.stopPropagation();
  }
  /** What is dropped or pasted on the bare paper goes into a box of its own there, as it would into any words. */
  private dropped(e: DragEvent): void {
    const { dataTransfer, clientX, clientY } = e;
    if (!this.onPaper(e) || this.fixed || !dataTransfer || dataTransfer.types.includes('application/x-nv-tab')) return;
    e.preventDefault();
    e.stopPropagation();
    this.begin(this.here(clientX, clientY)).view.contentDOM.dispatchEvent(new DragEvent('drop', { dataTransfer, clientX, clientY, bubbles: true, cancelable: true }));
  }
  paste(beside: FreeBox | null, e: ClipboardEvent): void {
    const { clipboardData } = e;
    if (this.fixed || !clipboardData) return;
    e.preventDefault();
    e.stopPropagation();
    const at = beside ? { ...beside.place, left: beside.place.left + 24, top: beside.place.top + 24 } : this.last();
    this.begin(at).view.contentDOM.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
  }
  nudge(box: FreeBox, by: Partial<Place>): void {
    box.place = { ...box.place, ...by };
    this.write('input.box', undefined, true);
    this.stand();
    box.dom.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  /** Moved or made wider with the pointer, the page scrolling when it comes to an edge. Escape puts it back. */
  hold(box: FreeBox, e: PointerEvent, how: 'move' | 'width'): void {
    if (this.fixed) return;
    const el = e.currentTarget as HTMLElement;
    const { scrollDOM } = this.note;
    const from = box.place;
    const was = { x: e.clientX + scrollDOM.scrollLeft, y: e.clientY + scrollDOM.scrollTop };
    let [x, y] = [e.clientX, e.clientY];
    let held = false;
    let frame = 0;
    el.setPointerCapture(e.pointerId);
    const lay = () => {
      const [dx, dy] = [x + scrollDOM.scrollLeft - was.x, y + scrollDOM.scrollTop - was.y];
      if (!held && Math.hypot(dx, dy) < 4) return;
      held = true;
      box.dom.toggleAttribute('data-held', true);
      box.place = how === 'width' ? { ...from, width: from.width + dx } : { ...from, ...this.inLine(box, from.left + dx, from.top + dy) };
      this.fit();
    };
    const roll = () => {
      frame = requestAnimationFrame(roll);
      if (!held) return;
      const r = scrollDOM.getBoundingClientRect();
      const by = (at: number, low: number, high: number) => (at < low + 28 ? at - low - 28 : at > high - 28 ? at - high + 28 : 0) / 3;
      const [l, t] = [scrollDOM.scrollLeft, scrollDOM.scrollTop];
      scrollDOM.scrollBy(by(x, r.left, r.right), how === 'move' ? by(y, r.top, r.bottom) : 0);
      if (l !== scrollDOM.scrollLeft || t !== scrollDOM.scrollTop) lay();
    };
    const move = (m: PointerEvent) => (([x, y] = [m.clientX, m.clientY]), lay());
    const done = (keep: boolean) => {
      cancelAnimationFrame(frame);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', gone);
      window.removeEventListener('keydown', key, true);
      box.dom.removeAttribute('data-held');
      if (!held) return void (how === 'move' && box.bar.focus({ preventScroll: true }));
      if (!keep) box.place = from;
      else this.write('input.box', undefined, true);
      this.stand();
    };
    const up = () => done(true);
    const gone = () => done(false);
    const key = (k: KeyboardEvent) => k.key === 'Escape' && (k.preventDefault(), k.stopPropagation(), done(false));
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', gone);
    window.addEventListener('keydown', key, true);
    frame = requestAnimationFrame(roll);
  }
  /** In line with the edge of another box, when it is as good as there. */
  private inLine(box: FreeBox, left: number, top: number): { left: number; top: number } {
    const near = (n: number, to: number[]) => to.reduce((best, t) => (Math.abs(t - n) < Math.abs(best - n) ? t : best), Infinity);
    const others = this.boxes.filter((b) => b !== box).map((b) => b.place);
    const [l, t] = [near(left, [FIRST.left, ...others.map((o) => o.left)]), near(top, [FIRST.top, ...others.map((o) => o.top)])];
    return { left: Math.abs(l - left) <= IN_LINE ? l : left, top: Math.abs(t - top) <= IN_LINE ? t : top };
  }
  menu(box: FreeBox, at: HTMLElement | { clientX: number; clientY: number }): void {
    const copy = () => void navigator.clipboard.writeText(box.box.text);
    openMenu(at, [
      { label: 'Cut', icon: 'scissors', run: () => (copy(), this.remove(box)) },
      { label: 'Copy', icon: 'copy', run: copy },
      { label: 'Duplicate', icon: 'plus', run: () => this.twin(box) },
      { separator: true },
      { label: 'Delete', icon: 'trash', danger: true, run: () => this.remove(box) },
    ]);
  }
  private twin(box: FreeBox): void {
    const { left, top, width, text } = box.box;
    const next = this.add({ left: left + 24, top: top + 24, width, text });
    this.write('input.box', undefined, true);
    this.stand();
    next.bar.focus();
  }

  // ── Which one has the keys ──

  entered(box: FreeBox): void {
    if (this.active === box) return;
    const was = this.active;
    this.active = box;
    box.over = new Set(this.lying(box));
    if (was) this.left(was);
    this.clear();
  }
  private looked(on: HTMLElement): void {
    if (on === this.note.contentDOM) return void queueMicrotask(() => document.activeElement === on && (this.written.length ? this.enter() : this.focus()));
    const at = this.boxes.find((b) => b.dom.contains(on));
    const tool = !!on.closest(TOOLS);
    for (const b of this.boxes) b.dom.toggleAttribute('data-on', b === at || (b === this.active && tool));
    if (at || tool || !this.active || !this.note.dom.contains(on)) return;
    const was = this.active;
    this.active = null;
    this.left(was);
    this.clear();
  }

  // ── What is marked and found in the note ──

  private marked: readonly DecorationSet[] = [];
  /** Marks on the whole note are drawn in the boxes they stand in. */
  private marks(all: readonly DecorationSet[]): void {
    const some = all.filter((s) => s.size);
    if (!some.length && !this.marked.length) return;
    this.marked = some;
    queueMicrotask(() => desks.get(this.note) === this && this.marked === some && this.draw());
  }
  private draw(): void {
    const { read, written } = this;
    const each: Range<Decoration>[][] = written.map(() => []);
    for (const set of this.marked)
      for (const c = set.iter(); c.value; c.next()) {
        const { from, to, value } = c;
        written.forEach((b, i) => {
          const start = read[i]?.from ?? Infinity;
          const end = start + b.view.state.doc.length;
          if (from < to ? from < end && to > start : false) {
            const [a, z] = [Math.max(from, start), Math.min(to, end)];
            if (!value.point || (a === from && z === to)) each[i].push(value.range(a - start, z - start));
          } else if (from === to && from >= start && from < (read[i + 1]?.from ?? Infinity) && (from <= end || value.spec.widget)) each[i].push(value.range(Math.min(from, end) - start));
        });
      }
    written.forEach((b, i) => b.mark(RangeSet.of(each[i], true)));
  }

  update(u: ViewUpdate): void {
    if (u.docChanged) this.take();
    if (u.transactions.some((tr) => tr.effects.some((e) => e.is(refreshPreview)))) queueMicrotask(() => this.boxes.forEach((b) => b.view.dispatch({ effects: refreshPreview.of(null) })));
    this.marks(u.state.facet(alsoInBoxes).map((of) => of(u.state)));
    const [was, now] = [u.startState, u.state].map((s) => (searchPanelOpen(s) ? getSearchQuery(s) : null));
    if (!now && !was) return;
    if (now && was && now.eq(was) && !u.docChanged && !u.selectionSet) return;
    // Not while the note's own editor is being drawn.
    queueMicrotask(() => desks.get(this.note) === this && this.mark(u.transactions.some((tr) => tr.isUserEvent('select.search'))));
  }
  private mark(go: boolean): void {
    const { state } = this.note;
    const query = searchPanelOpen(state) ? getSearchQuery(state) : null;
    const { from, to } = state.selection.main;
    const { read } = this;
    this.written.forEach((box, i) => {
      const all: { from: number; to: number }[] = [];
      let on = -1;
      if (query?.valid && read[i]) {
        const found = query.getCursor(box.view.state);
        for (let m = found.next(); !m.done && all.length < 999; m = found.next()) {
          all.push({ from: m.value.from, to: m.value.to });
          if (read[i].from + m.value.from === from && read[i].from + m.value.to === to) on = m.value.from;
        }
      }
      box.view.dispatch({ effects: [foundHere.of({ all, on }), ...(go && on >= 0 ? [EditorView.scrollIntoView(on, { y: 'center' })] : [])] });
    });
  }
}

/** The whole of a note, drawn as a free page. */
export function freePage(made: FreeHost): Extension {
  class Paper extends WidgetType {
    eq(): boolean {
      return true;
    }
    toDOM(view: EditorView): HTMLElement {
      return freeOn(view)!.dom;
    }
    updateDOM(dom: HTMLElement, view: EditorView): boolean {
      return freeOn(view)?.dom === dom;
    }
    ignoreEvent(): boolean {
      return true;
    }
    get estimatedHeight(): number {
      return 600;
    }
  }
  const laid = ({ doc }: EditorState): DecorationSet =>
    Decoration.set([doc.length ? Decoration.replace({ widget: new Paper(), block: true }).range(0, doc.length) : Decoration.widget({ widget: new Paper(), block: true, side: 1 }).range(0)]);
  return [
    propertiesHidden.of(true),
    // Asked to bring a place of the note into sight, it is the box there that is.
    EditorView.scrollHandler.of((view, range, { y, yMargin }) => {
      queueMicrotask(() => freeOn(view)?.into(range.head, y, yMargin));
      return true;
    }),
    StateField.define<DecorationSet>({ create: laid, update: (was, tr) => (tr.docChanged ? laid(tr.state) : was), provide: (f) => EditorView.decorations.from(f) }),
    ViewPlugin.define((view) => {
      const desk = new FreeDesk(view, made);
      return {
        update: (u: ViewUpdate) => {
          desk.update(u);
          if (u.startState.readOnly !== u.state.readOnly) queueMicrotask(() => desks.get(view) === desk && desk.again());
        },
        destroy: () => desk.destroy(),
      };
    }),
  ];
}
