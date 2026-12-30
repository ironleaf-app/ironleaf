// The hand with the pen: draws, tidies a stroke held still, rubs out, picks strokes up with the lasso and puts shapes
// down. What is drawn is given to the ink when the pen is lifted.

import { frameOf, pressOf, reach, strokePath } from '../../../../shared/ink-outline';
import type { Dot, Heard, InkGroup, Stroke, WordMark } from '../../../../shared/note-ink';
import { pointsOf, shapeOf, snapTo, type Shape, type XY } from '../../../../shared/tidy-shape';
import { byDay, inkColour, type Board } from './board';
import { Lasso } from './lasso';
import { byOf, emOf, groupOf, looseOf, without, type Loose } from './loose';
import type { Place } from './page';
import { nibNow, penNow, putPenAway, setPen, type Tool } from './pen';
import { goesOn, scaled } from './shapes';

const SVG = 'http://www.w3.org/2000/svg';
const STILL = 430;
/** Strokes this close in time and place are one drawing. */
const TOGETHER = 2500;

interface Going {
  id: number;
  tool: Tool;
  raw: XY[];
  dots: Dot[];
  began: number;
  last: { x: number; y: number; t: number; press: number };
  still: { x: number; y: number; timer: ReturnType<typeof setTimeout> | undefined };
  /** Held still and made tidy: the shape, and where the pen was when it was. */
  tidy: { shape: Shape; from: XY; now: Shape; after: number } | null;
  moved: boolean;
}

export interface HandHost {
  board: Board;
  /** Draws the ink again once the page has settled. */
  redraw(): void;
  /** Something changed that the bar shows. */
  changed(): void;
  /** A stroke was drawn. */
  drew(): void;
  /** How far a recording of the note is, when one is going on. */
  heard(): Heard | undefined;
}

/** A pen has been used on this PC since the app was opened: fingers are for moving the page then, not for drawing. */
let penSeen = false;

export class Hand {
  readonly over = document.createElement('div');
  private live = document.createElementNS(SVG, 'svg');
  private path = document.createElementNS(SVG, 'path');
  private going: Going | null = null;
  private last: { id: string; end: number } | null = null;
  readonly lasso: Lasso;
  /** A pen is over the page now. */
  private penNear = false;
  private leaving: ReturnType<typeof setTimeout> | undefined;
  private left: () => void = () => {};

  constructor(private host: HandHost) {
    this.lasso = new Lasso(host.board, host.changed);
    this.over.className = 'x-pen-hand';
    this.over.tabIndex = -1;
    this.over.setAttribute('role', 'application');
    this.over.setAttribute('aria-label', 'Drawing on the page');
    this.live.setAttribute('class', 'x-pen-live');
    this.live.setAttribute('aria-hidden', 'true');
    this.live.append(this.path);
    this.over.append(this.live, this.lasso.frame);
    const on = <K extends keyof HTMLElementEventMap>(name: K, fn: (e: HTMLElementEventMap[K]) => void) => this.over.addEventListener(name, fn);
    on('pointerdown', (e) => this.down(e));
    on('pointermove', (e) => this.move(e));
    on('pointerup', (e) => this.up(e));
    on('pointercancel', (e) => e.pointerId === this.going?.id && this.stop());
    on('pointerenter', (e) => e.pointerType === 'pen' && this.nearby(true));
    on('pointerleave', (e) => e.pointerType === 'pen' && this.nearby(false));
    on('contextmenu', (e) => e.preventDefault());
    // The words underneath are not pressed, chosen or given the keys while the pen is out.
    on('mousedown', (e) => e.preventDefault());
    this.scroller.append(this.over);
    this.fit();
  }

  private get board(): Board {
    return this.host.board;
  }
  private get scroller(): HTMLElement {
    return this.board.page.scroller;
  }
  /** As tall as what it lies over. */
  fit(): void {
    const all = [...this.scroller.children].filter((c): c is HTMLElement => c instanceof HTMLElement && c !== this.over && !c.classList.contains('x-pen-layer'));
    const top = this.scroller.getBoundingClientRect().top - this.scroller.scrollTop;
    this.over.style.height = `${Math.max(this.scroller.clientHeight, ...all.map((c) => c.getBoundingClientRect().bottom - top))}px`;
    this.over.style.width = this.board.page.wide ? `${Math.max(this.scroller.clientWidth, ...all.map((c) => c.getBoundingClientRect().right - this.scroller.getBoundingClientRect().left + this.scroller.scrollLeft))}px` : '';
    this.over.dataset.tool = penNow().tool;
    this.over.dataset.touch = this.penNear || !penSeen ? 'draws' : 'scrolls';
  }
  destroy(): void {
    this.stop();
    clearTimeout(this.leaving);
    this.over.remove();
  }
  /** Tells when the pen has been away from the page a moment. */
  watch(left: () => void): void {
    this.left = left;
    this.nearby(true);
  }
  private nearby(is: boolean): void {
    penSeen = true;
    this.penNear = is;
    this.over.dataset.touch = is ? 'draws' : 'scrolls';
    clearTimeout(this.leaving);
    if (!is) this.leaving = setTimeout(() => this.left(), 1200);
  }

  /** From the window's pixels to the page's own. */
  private get by(): XY {
    return byOf(this.scroller);
  }
  private get em(): number {
    return emOf(this.scroller);
  }

  // ── A stroke ──

  private toolOf(e: PointerEvent): Tool {
    // The pen's other end rubs out, and its button picks up, whatever is chosen in the bar.
    if (e.pointerType === 'pen' && e.buttons & 32) return 'rubber';
    if (e.pointerType === 'pen' && e.buttons & 2) return 'lasso';
    return penNow().tool;
  }

  private down(e: PointerEvent): void {
    if (e.pointerType === 'pen') penSeen = true;
    // A hand resting on the glass while a pen is about is only a hand.
    else if (e.pointerType === 'touch' && penSeen) return;
    if (this.going || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    this.over.setPointerCapture(e.pointerId);
    this.over.focus({ preventScroll: true });
    const [bx, by] = this.by;
    const [x, y] = [e.clientX - bx, e.clientY - by];
    const tool = this.toolOf(e);
    if (tool !== 'lasso') this.lasso.letGo();
    else if (this.lasso.inFrame(e.clientX, e.clientY)) return this.lasso.lift(e);
    const press = e.pointerType === 'pen' && e.pressure ? e.pressure : 0.42;
    this.going = { id: e.pointerId, tool, raw: [[x, y]], dots: [[x, y, press]], began: Date.now(), last: { x, y, t: e.timeStamp, press }, still: { x, y, timer: undefined }, tidy: null, moved: false };
    this.path.style.fill = tool === 'lasso' ? 'var(--leaf)' : tool === 'rubber' ? 'none' : inkColour(this.nib(tool));
    this.live.dataset.under = String(tool === 'marker');
    const { page } = this.board;
    byDay(this.live, tool !== 'lasso' && !!page.tie({ left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY })?.stand.day);
    if (tool === 'rubber') this.rubTo(e.clientX, e.clientY, null);
    else this.paint();
    this.wait();
  }
  private nib(tool: Tool): { tool: Stroke['tool']; ink: string; wide: number } {
    const s = penNow();
    const nib = nibNow({ ...s, tool });
    return { tool: tool === 'marker' ? 'highlighter' : 'pen', ...nib };
  }

  private move(e: PointerEvent): void {
    if (this.lasso.carrying && e.buttons) return this.lasso.carry(e.clientX, e.clientY);
    const g = this.going;
    if (!g || e.pointerId !== g.id) return;
    const [bx, by] = this.by;
    for (const one of e.getCoalescedEvents?.().concat(e) ?? [e]) this.dot(g, one, bx, by);
    const [x, y] = [e.clientX - bx, e.clientY - by];
    if (Math.hypot(x - g.still.x, y - g.still.y) > 4) {
      g.still.x = x;
      g.still.y = y;
      g.moved = true;
      if (!g.tidy) this.wait();
    }
    if (g.tool === 'rubber') return this.rubTo(e.clientX, e.clientY, this.rubbed);
    if (g.tidy && goesOn(g.raw.slice(g.tidy.after - 1), g.tidy.shape)) {
      g.tidy = null;
      this.wait();
    }
    if (g.tidy) this.size(g, x, y);
    this.paint();
  }
  private dot(g: Going, e: PointerEvent, bx: number, by: number): void {
    const [x, y] = [e.clientX - bx, e.clientY - by];
    const far = Math.hypot(x - g.last.x, y - g.last.y);
    if (far < 0.6 || e.timeStamp < g.last.t) return;
    const seconds = Math.max(0.001, (e.timeStamp - g.last.t) / 1000);
    const felt = e.pointerType === 'pen' && e.pressure > 0;
    const press = felt ? g.last.press + (e.pressure - g.last.press) * 0.6 : pressOf(far / this.em / seconds, g.last.press);
    // A little of the last place is kept in this one: it takes the jitter of a mouse out and lags by less than a dot.
    const [px, py] = g.dots[g.dots.length - 1];
    const hold = felt ? 0.78 : 0.62;
    g.raw.push([x, y]);
    g.dots.push([px + (x - px) * hold, py + (y - py) * hold, press]);
    g.last = { x, y, t: e.timeStamp, press };
  }

  private paint(): void {
    const g = this.going;
    if (!g) return;
    const { d } = this.shown(g);
    this.path.setAttribute('d', d);
  }
  /** What the stroke in hand looks like now. */
  private shown(g: Going): { d: string; dots: Dot[]; even: boolean } {
    if (g.tool === 'lasso') return { d: strokePath(g.dots, 1.6, true), dots: g.dots, even: true };
    const half = (this.nib(g.tool).wide * this.em) / 100;
    if (g.tool === 'shape' || g.tidy) {
      const shape = g.tidy ? g.tidy.now : this.shapeTo(g);
      const dots = pointsOf(shape, half).map(([x, y]): Dot => [x, y, 0.5]);
      return { d: strokePath(dots, half, true), dots, even: true };
    }
    const end = g.raw[g.raw.length - 1];
    const dots: Dot[] = [...g.dots, [end[0], end[1], g.last.press]];
    return { d: strokePath(dots, half, g.tool === 'marker'), dots, even: g.tool === 'marker' };
  }

  // ── Tidy shapes ──

  private wait(): void {
    const g = this.going;
    if (!g) return;
    clearTimeout(g.still.timer);
    if (g.tool === 'pen' || g.tool === 'marker') g.still.timer = setTimeout(() => {
      // A busy moment is not a still hand: what the pen did meanwhile comes in first.
      const { x, y } = g.still;
      requestAnimationFrame(() => setTimeout(() => this.going === g && g.still.x === x && g.still.y === y && this.tidy()));
    }, STILL);
  }
  private tidy(): void {
    const g = this.going;
    if (!g || g.tidy) return;
    const shape = shapeOf(g.raw, this.em);
    if (!shape || (g.tool === 'marker' && shape.kind !== 'line')) return;
    // A short stroke held for a moment is somebody thinking, not a line to be ruled.
    if (shape.kind === 'line' && Math.hypot(shape.a[0] - shape.b[0], shape.a[1] - shape.b[1]) < this.em * 1.4) return;
    g.tidy = { shape, from: [g.last.x, g.last.y], now: shape, after: g.raw.length };
    this.fitWords(g);
    this.paint();
    this.path.animate([{ opacity: 0.25 }, { opacity: 1 }], { duration: still() ? 0 : 180, easing: 'ease-out' });
  }
  /** Shows the ring round the word, or the line under it, as it will be. */
  private fitWords(g: Going): void {
    if (!g.tidy) return;
    const snap = this.snap(g.tidy.now, g.tool);
    const row = snap?.place.stand.rows[0];
    if (!row) return;
    const [bx, by] = this.by;
    const { now } = g.tidy;
    if (now.kind === 'bracket') return void (g.tidy.now = { ...now, top: row.top - by, bottom: (snap.place.stand.foot ?? now.bottom + by) - by });
    if (snap.place.stand.rows.length > 1) return;
    const [left, right, top, bottom] = [row.left - bx, row.right - bx, row.top - by, row.bottom - by];
    const em = snap.place.stand.em;
    if (snap.mark === 'ring') g.tidy.now = { kind: 'oval', x: (left + right) / 2, y: (top + bottom) / 2, rx: (right - left) / 2 + em * 0.21, ry: (bottom - top) / 2 + em * 0.1 };
    else {
      const y = snap.mark === 'underline' ? bottom - em * 0.04 : (top + bottom) / 2 + (snap.mark === 'strike' ? em * 0.05 : 0);
      g.tidy.now = { kind: 'line', a: [left - em * 0.06, y], b: [right + em * 0.06, y] };
    }
  }
  /** Dragged on after it was tidied: a line's end goes with the pen, anything else grows about its middle. */
  private size(g: Going, x: number, y: number): void {
    const t = g.tidy!;
    const [fx, fy] = t.from;
    if (Math.hypot(x - fx, y - fy) < 7) {
      t.now = t.shape;
      return this.fitWords(g);
    }
    const s = t.shape;
    if (s.kind === 'line' || s.kind === 'arrow') {
      const start = Math.hypot(s.a[0] - fx, s.a[1] - fy) < Math.hypot(s.b[0] - fx, s.b[1] - fy);
      t.now = { ...s, ...(start ? { a: [x, y] } : { b: [x, y] }) };
      return s.kind === 'line' ? this.fitWords(g) : undefined;
    }
    const f = frameOf([{ dots: pointsOf(s, 2).map(([px, py]): Dot => [px, py, 0]) }]);
    const [cx, cy] = [(f.left + f.right) / 2, (f.top + f.bottom) / 2];
    const by = Math.max(0.15, Math.min(12, Math.hypot(x - cx, y - cy) / Math.max(4, Math.hypot(fx - cx, fy - cy))));
    t.now = scaled(s, cx, cy, by);
  }
  /** The shape chosen in the bar, from where the pen went down to where it is. */
  private shapeTo(g: Going): Shape {
    const [a, b] = [g.raw[0], g.raw[g.raw.length - 1]];
    const [left, right, top, bottom] = [Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1])];
    switch (penNow().shape) {
      case 'line':
        return { kind: 'line', a, b: Math.abs(a[1] - b[1]) < 6 ? [b[0], a[1]] : b };
      case 'arrow':
        return { kind: 'arrow', a, b, at: 'end' };
      case 'oval':
        return { kind: 'oval', x: (left + right) / 2, y: (top + bottom) / 2, rx: (right - left) / 2, ry: (bottom - top) / 2 };
      case 'box':
        return { kind: 'box', left, top, right, bottom };
      case 'triangle':
        return { kind: 'triangle', points: [[(left + right) / 2, top], [right, bottom], [left, bottom]] };
      case 'tick':
        return { kind: 'tick', points: [[left, top + (bottom - top) * 0.6], [left + (right - left) * 0.34, bottom], [right, top]] };
      case 'bracket':
        return { kind: 'bracket', side: b[0] >= a[0] ? 'left' : 'right', x: b[0] >= a[0] ? left : right, top, bottom, deep: Math.min(right - left, this.em * 0.6) };
    }
  }
  /** The words a tidy shape means, when it means some. */
  private snap(shape: Shape, tool: Tool): { mark: WordMark; place: Place } | null {
    const [bx, by] = this.by;
    const out = scaled(shape, 0, 0, 1, bx, by);
    const f = frameOf([{ dots: pointsOf(out, 2).map(([x, y]): Dot => [x, y, 0]) }]);
    const { page } = this.board;
    if (out.kind === 'bracket') {
      const place = page.tieLines(f, out.side);
      return place && { mark: 'bracket', place };
    }
    if (out.kind !== 'line' && out.kind !== 'oval') return null;
    const words = page.words(f);
    if (tool === 'marker') {
      if (out.kind !== 'line' || Math.abs(out.a[1] - out.b[1]) > this.em) return null;
      const over = words.filter((w) => Math.min(f.right, w.right) - Math.max(f.left, w.left) > Math.min((w.right - w.left) * 0.35, this.em * 0.8) && f.top < w.bottom && f.bottom > w.top);
      const place = over.length ? page.tieWords(over[0], over[over.length - 1]) : null;
      return place && { mark: 'mark', place };
    }
    const snap = snapTo(out, words, this.em);
    const place = snap && page.tieWords(words[snap.first], words[snap.last]);
    return place && { mark: snap.mark, place };
  }

  // ── Lifting it ──

  private up(e: PointerEvent): void {
    if (this.lasso.carrying) return this.lasso.drop();
    const g = this.going;
    if (!g || e.pointerId !== g.id) return;
    const [bx, by] = this.by;
    this.dot(g, e, bx, by);
    const { dots } = this.shown(g);
    this.stop();
    if (g.tool === 'rubber') return void (this.rubbing = false);
    if (g.tool === 'lasso') return this.lasso.choose(g.raw.map(([x, y]): XY => [x + bx, y + by]));
    if (g.tool === 'shape' && !g.moved) return;
    const shape = g.tidy ? g.tidy.now : g.tool === 'shape' ? this.shapeTo(g) : null;
    const snap = shape && this.snap(shape, g.tool);
    const nib = this.nib(g.tool);
    const half = (nib.wide * this.em) / 200;
    const loose: Loose = { dots: dots.map(([x, y, p]): Dot => [x + bx, y + by, p]), half, tool: nib.tool, ink: nib.ink, began: g.began, took: Date.now() - g.began, ...(snap ? { mark: snap.mark } : {}) };
    const id = this.put(loose, shape !== null, snap?.place);
    this.last = id && !shape ? { id, end: Date.now() } : null;
    this.host.redraw();
    this.host.drew();
  }
  private stop(): void {
    if (this.going) clearTimeout(this.going.still.timer);
    this.going = null;
    this.path.setAttribute('d', '');
  }

  /** Gives a stroke to the ink: with what was drawn there a moment ago, or as a drawing of its own. */
  private put(loose: Loose, alone: boolean, place?: Place): string | null {
    const { ink } = this.board;
    const was = !alone && this.last && Date.now() - loose.took - this.last.end < TOGETHER ? this.board.drawn.get(this.last.id) : undefined;
    const old = was && was.pieces.length === 1 && was.group.strokes[0].tool === loose.tool && ink.groups.includes(was.group) ? was : undefined;
    const em = this.em;
    if (old) {
      const strokes = looseOf(this.board, old.group.id);
      const [a, b] = [frameOf(strokes), frameOf([loose])];
      const all = frameOf([...strokes, loose]);
      if (b.left < a.right + em * 1.3 && b.right > a.left - em * 1.3 && b.top < a.bottom + em * 0.9 && b.bottom > a.top - em * 0.9 && all.bottom - all.top < em * 7) {
        const group = groupOf(this.board, [...strokes, loose], undefined, old.group.heard);
        if (group) {
          ink.change([old.group], [group]);
          return group.id;
        }
      }
    }
    const group = groupOf(this.board, [loose], place, this.host.heard());
    if (group) ink.change([], [group]);
    return group?.id ?? null;
  }
  // ── The rubber ──

  private rubbing = false;
  private rubbed: XY | null = null;
  /** All the way there from where it was: a quick hand skips places. */
  private rubTo(x: number, y: number, from: XY | null): void {
    this.rubbed = [x, y];
    const [fx, fy] = from ?? [x, y];
    const steps = Math.max(1, Math.min(200, Math.ceil(Math.hypot(x - fx, y - fy) / (this.em * 0.5))));
    for (let i = 1; i <= steps; i++) this.rub(fx + ((x - fx) * i) / steps, fy + ((y - fy) * i) / steps);
  }
  private rub(x: number, y: number): void {
    const { ink } = this.board;
    const near = this.em * 0.42;
    const out: InkGroup[] = [];
    const put: InkGroup[] = [];
    for (const { group } of this.board.drawn.values()) {
      const hit = new Set(this.board.strokesOf(group.id).filter((s) => reach(s.dots, x, y) < near + s.half).map((s) => s.stroke));
      if (!hit.size) continue;
      out.push(group);
      const left = without(this.board, group, hit);
      if (left) put.push(left);
    }
    if (!out.length) return;
    ink.change(out, put);
    // All one pass of the rubber takes is one thing to undo.
    if (this.rubbing) ink.join();
    this.rubbing = true;
    this.board.now();
    this.host.changed();
  }
  /** The pen's keys. True when one was for it. */
  key(e: KeyboardEvent): boolean {
    const { lasso: held } = this;
    const { ink } = this.board;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    const nudge = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (mod && !e.altKey) {
      if (k === 'z') e.shiftKey ? ink.redo() : ink.undo();
      else if (k === 'y') ink.redo();
      else if (k === 'a') held.holdAll();
      else if (k === 'v') held.paste();
      else if (k === 'c' && held.size) held.keep();
      else if (k === 'x' && held.size) held.keep(), held.rub();
      else if (k === 'd' && held.size) held.copy();
      else return false;
      if (k === 'z' || k === 'y') held.letGo();
      return true;
    }
    if (mod || e.altKey) return false;
    if (e.key === 'Escape') {
      if (this.going) this.stop();
      else if (held.size) held.letGo();
      else putPenAway();
    } else if (nudge && held.size) held.move(nudge[0] * this.em * (e.shiftKey ? 1 : 0.2), nudge[1] * this.em * (e.shiftKey ? 1 : 0.2));
    else if ((e.key === 'Delete' || e.key === 'Backspace') && held.size) held.rub();
    else if (/^[123]$/.test(k)) setPen({ tool: 'pen', which: Number(k) - 1 });
    else if (k === 'h') setPen({ tool: 'marker' });
    else if (k === 'r' || k === 'e') setPen({ tool: 'rubber' });
    else if (k === 'l') setPen({ tool: 'lasso' });
    else if (k === 's') setPen({ tool: 'shape' });
    else return false;
    return true;
  }
}

export const still = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;
