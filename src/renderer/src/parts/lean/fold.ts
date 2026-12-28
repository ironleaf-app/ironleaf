// The folding itself. The page is laid out once as it will be, everything is moved back to where it was, and then let go:
// nothing is laid out again while it moves. A line that stays glides to its new place, a run of words at a time where a
// paragraph has closed up round it; a line that rests sinks into the gap it leaves; one that comes back opens out of it.

import { restsOf, type Lean, type Rest } from '../../../../shared/lean';
import type { Unit } from './draw';
import type { At } from './state';

const TIME = 240;
const EASE = 'cubic-bezier(.2, .8, .25, 1)';

interface Spot {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface Word {
  node: Text;
  from: number;
  to: number;
  piece: number;
  /** Where it was in the window, and where it is once the page is laid out again. */
  was?: Spot;
  now?: Spot;
}
/** Some words of one line that move together, drawn over the paragraph while they do. */
interface Run {
  unit: Unit;
  el: HTMLElement;
  words: Word[];
}
/** Where the line of the real page that a unit is drawn from stands, for the first and the last moment. */
export type Real = (unit: Unit) => At | null;

type Move = (el: HTMLElement, frames: Keyframe[]) => void;

export interface Hold {
  piece: number;
  /** Where its line should stand in the window. */
  y: number;
}
interface How {
  /** Opened by hand: they stay, and their mark folds them again. */
  opened?: ReadonlySet<number>;
  hold?: Hold | null;
  /** Start from the real page, or end on it. */
  from?: Real;
  onto?: Real;
  still?: boolean;
}

const range = document.createRange();
const spotOf = (r: DOMRect): Spot => ({ x: r.x, y: r.y, w: r.width, h: r.height });
const less = (a: Spot, b: At) => ({ x: a.x - b.x, y: a.y - b.y });
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The first letter to be read in something, which stands where it does whatever is round it. */
export function leadOf(el: HTMLElement): Spot {
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode() as Text | null; n; n = walk.nextNode() as Text | null) {
    const at = n.data.search(/\S/);
    if (at < 0 || n.parentElement?.closest('.x-lean-mark')) continue;
    range.setStart(n, at);
    range.setEnd(n, at + 1);
    const r = range.getBoundingClientRect();
    if (r.height) return spotOf(r);
  }
  return spotOf(el.getBoundingClientRect());
}

/** A table too wide for the page stands as cards: a row is a thing, its facts under its name (write.css). */
const asCards = (row: HTMLElement) => !!row.closest('.nv-wordy') && getComputedStyle(row.closest('table')!).display === 'block';

const leadOfUnit = (u: Unit) => (u.kind === 'head' ? spotOf(u.el.getBoundingClientRect()) : leadOf(u.el));

export class Fold {
  private keep: Uint8Array;
  private readonly unitOf: (Unit | undefined)[] = [];
  private readonly on = new Set<Unit>();
  private moves: Animation[] = [];
  private runs: Run[] = [];
  private held: HTMLElement[] = [];
  private readonly going = new Map<HTMLElement, Animation>();
  private readonly marks = new Map<number, HTMLButtonElement>();
  /** Outermost first, so what holds a thing is placed before it. */
  private readonly ordered: Unit[];
  /** The widths of each table's columns, so they stand still while its rows come and go. */
  private readonly columns = new Map<HTMLTableElement, number[]>();
  /** What is on show, read once a move. */
  private view = { top: 0, bottom: 0 };
  private turn = 0;
  private marked = '';

  constructor(
    /** What is laid out, and in it the note's words. */
    private readonly box: HTMLElement,
    private readonly words: HTMLElement,
    private readonly note: Lean,
    private readonly units: readonly Unit[],
    private readonly scroller: HTMLElement | null,
  ) {
    this.keep = new Uint8Array(note.pieces.length).fill(1);
    for (const u of units) {
      this.on.add(u);
      for (let i = u.first; i < u.last; i++) this.unitOf[i] = u;
    }
    const deep = (u: Unit): number => (u.up ? deep(u.up) + 1 : 0);
    this.ordered = units.map((u) => [deep(u), u] as const).sort((a, b) => a[0] - b[0]).map(([, u]) => u);
  }

  get kept(): Uint8Array {
    return this.keep;
  }

  /** The piece at a place in the window: the one there, or the nearest above it. */
  pieceAt(x: number, y: number): number {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('.x-lean-bit, .x-lean-unit');
    const unit = el && this.units.find((u) => u.el === el || (u.first < u.last && u.el.contains(el) && u.bits?.some((b) => b.includes(el))));
    if (unit) {
      const bit = unit.bits?.findIndex((b) => b.includes(el)) ?? -1;
      if (bit >= 0) return unit.first + bit;
    }
    let best = -1;
    let far = Infinity;
    this.note.pieces.forEach((_, i) => {
      if (!this.keep[i] || !this.unitOf[i]) return;
      const at = this.lineOf(i);
      const off = y < at.y ? (at.y - y) * 1.5 : Math.max(0, y - at.y - at.h);
      if (off < far) [far, best] = [off, i];
    });
    return best;
  }

  /** Where a piece's first line stands. For one that rests, the end of what is before it. */
  lineOf(piece: number): Spot {
    for (let i = piece; i >= 0; i--) {
      const u = this.unitOf[i];
      if (!u || !this.keep[i]) continue;
      const bit = u.bits?.[i - u.first]?.[0];
      const at = bit ? leadOf(bit) : leadOf(u.el);
      if (i === piece) return at;
      const all = u.bits?.[i - u.first]?.at(-1)?.getClientRects();
      const end = all?.length ? spotOf(all[all.length - 1]) : at;
      return { ...end, y: end.y + (u.bits && this.unitOf[piece] === u ? 0 : end.h) };
    }
    const next = this.note.pieces.findIndex((_, i) => i > piece && !!this.keep[i] && !!this.unitOf[i]);
    return next < 0 ? spotOf(this.box.getBoundingClientRect()) : leadOf(this.unitOf[next]!.el);
  }

  /** The line the keys are on is marked and brought into sight. */
  point(piece: number): void {
    for (const el of this.box.querySelectorAll('.is-now')) el.classList.remove('is-now');
    const u = this.unitOf[piece];
    const els = u?.bits?.[piece - u.first] ?? (u ? [u.el] : []);
    for (const el of els) el.classList.add('is-now');
    els[0]?.scrollIntoView({ block: 'nearest' });
  }
  isAt(piece: number): boolean {
    const u = this.unitOf[piece];
    return !!(u?.bits?.[piece - u.first]?.[0] ?? u?.el)?.classList.contains('is-now');
  }

  // ── What is there ──

  private near(s: Spot | undefined): boolean {
    return !!s && s.y < this.view.bottom + 160 && s.y + s.h > this.view.top - 160;
  }

  /** The words of a paragraph that is about to close up or open out. */
  private wordsOf(u: Unit): Word[] {
    const out: Word[] = [];
    u.bits!.forEach((bit, n) => {
      for (const span of bit) {
        const walk = document.createTreeWalker(span, NodeFilter.SHOW_TEXT);
        for (let node = walk.nextNode() as Text | null; node; node = walk.nextNode() as Text | null)
          for (const m of node.data.matchAll(/[\u3040-\u9fff\uac00-\ud7af]|[^\s\u3040-\u9fff\uac00-\ud7af]+/g)) out.push({ node, from: m.index, to: m.index + m[0].length, piece: u.first + n });
      }
    });
    return out;
  }
  private place(w: Word): Spot | undefined {
    range.setStart(w.node, w.from);
    range.setEnd(w.node, w.to);
    const r = range.getBoundingClientRect();
    return r.width ? spotOf(r) : undefined;
  }

  // ── The marks where something rests ──

  private putMarks(rests: readonly Rest[], opened: ReadonlySet<number> | undefined): HTMLElement[] {
    const fresh: HTMLElement[] = [];
    const wanted = new Set(rests.map((r) => r.after));
    for (const [after, el] of this.marks) if (!wanted.has(after)) (el.parentElement?.classList.contains('x-lean-top') ? el.parentElement : el).remove(), this.marks.delete(after);
    for (const r of rests) {
      const open = opened?.has(r.from);
      let el = this.marks.get(r.after);
      if (!el) {
        el = document.createElement('button');
        el.type = 'button';
        el.className = 'x-lean-mark';
        this.marks.set(r.after, el);
        fresh.push(el);
      }
      const { pieces } = this.note;
      const inside = r.after >= 0 && pieces[r.after].block === pieces[r.to - 1].block;
      el.textContent = open ? 'Fold' : inside ? `+${r.count}` : r.say;
      el.title = open ? `Fold ${r.say} away again` : `${r.say} resting here. Press to open just this.`;
      el.setAttribute('aria-label', open ? `Fold ${r.say} away` : `Open ${r.say} here`);
      el.setAttribute('aria-expanded', String(!!open));
      el.dataset.from = String(r.from);
      el.dataset.to = String(r.to);
      this.putMark(el, r.after);
    }
    return fresh;
  }
  private putMark(el: HTMLElement, after: number): void {
    let i = after;
    while (i >= 0 && !this.unitOf[i]) i--;
    if (i < 0) {
      const first = [...this.words.children].find((c) => !c.classList.contains('x-lean-top'));
      return void (first && this.lineOver(first, el));
    }
    const u = this.unitOf[i]!;
    // As cards a table's heading isn't shown, nor anything put in it.
    if (u.kind === 'row' && u.el.closest('thead') && asCards(u.el)) return void this.lineOver(u.el.closest('.nv-wordy')!, el);
    const bit = u.bits?.[i - u.first]?.at(-1);
    if (bit) return void (bit.nextSibling !== el && bit.after(el));
    // Beside its row where there is room, so the row is no taller for it.
    el.classList.toggle('is-beside', u.kind === 'row' && !u.el.closest('.nv-wordy, .nv-wide'));
    const host = u.kind === 'row' ? [...(u.el as HTMLTableRowElement).cells].at(-1)! : u.kind === 'title' ? (u.el.querySelector<HTMLElement>('.callout-title-text') ?? u.el) : u.el;
    if (u.kind === 'code') return void (u.el.nextSibling !== el && u.el.after(el));
    const block = [...host.children].find((c) => c.matches('ul, ol, p, pre, div, blockquote'));
    if (block?.tagName === 'P' && u.kind === 'task') block.append(el);
    else if (block) block.before(el);
    else if (host.lastChild !== el) host.append(el);
  }

  /** On a line of its own over something. */
  private lineOver(below: Element, el: HTMLElement): void {
    if (el.parentElement?.classList.contains('x-lean-top')) return;
    const line = document.createElement('p');
    line.className = 'x-lean-top';
    line.append(el);
    below.before(line);
  }

  /** Where the held line goes. When it rests, what is left before it isn't pushed off the top to keep its place: the page
   *  goes back to its top when that shows it, or to that line. */
  private heightFor({ piece, y }: Hold): number {
    const before = this.keep[piece] ? -1 : this.keep.lastIndexOf(1, piece);
    if (before < 0 || !this.unitOf[before]) return y;
    const { top, bottom } = this.view;
    const [first, end] = [this.lineOf(before).y, this.lineOf(piece).y];
    if (y - (end - first) >= top + 24) return y;
    const down = this.scroller!.scrollTop;
    const half = (bottom - top) / 2;
    return first + down < top + half ? end + down : top + 24 + Math.min(end - first, half);
  }

  // ── From one page to the next ──

  /** What stays, from now on. Resolves true when everything has come to rest, false when something else began first. */
  async show(keep: Uint8Array, { opened, hold, from, onto, still: atOnce = still() }: How = {}): Promise<boolean> {
    const marked = [...(opened ?? [])].join();
    // A drag gives many levels between two that differ: what is under way goes on.
    if (!from && !onto && marked === this.marked && keep.every((k, i) => k === this.keep[i])) return true;
    this.marked = marked;
    const mine = ++this.turn;
    this.view = this.scroller?.getBoundingClientRect() ?? { top: 0, bottom: innerHeight };
    const { on, unitOf, units } = this;
    const wasOn = new Set(on);
    const old = this.keep;
    const all = keep.every(Boolean);
    const near = new Set<Unit>();
    const staying = (u: Unit): boolean => {
      if (u.kind === 'head') return true;
      if (u.kind === 'stray') return all;
      for (let i = u.from; i < u.to; i++) if (keep[i]) return true;
      return false;
    };

    // 1. Where everything is, as it is seen now, half way through a move or not.
    const was = new Map<Unit, Spot>();
    const words = new Map<Unit, Word[]>();
    if (!atOnce) {
      let lastShift = { x: 0, y: 0 };
      let known = false;
      const shifts = new Map<Unit, At>();
      if (from) {
        const waiting: Unit[] = [];
        for (const u of units) {
          if (u.first === u.last && u.kind !== 'head') continue;
          const real = from(u);
          if (real) {
            lastShift = less({ ...real, w: 0, h: 0 }, leadOfUnit(u));
            if (u.kind === 'head') {
              shifts.set(u, lastShift);
              continue;
            }
            if (!known) for (const w of waiting) shifts.set(w, lastShift);
            known = true;
          }
          if (known) shifts.set(u, lastShift);
          else waiting.push(u);
        }
      }
      const shiftOf = (u: Unit) => shifts.get(u) ?? shifts.get(unitOf.find((x, i) => i >= u.from && !!x)!) ?? { x: 0, y: 0 };
      for (const u of on) {
        const s = spotOf(u.el.getBoundingClientRect());
        const d = from ? shiftOf(u) : { x: 0, y: 0 };
        was.set(u, { ...s, x: s.x + d.x, y: s.y + d.y });
        if (!this.near(was.get(u))) continue;
        near.add(u);
        if (!u.bits) continue;
        let changed = false;
        for (let i = u.first; i < u.last; i++) changed ||= !!keep[i] !== !!old[i];
        if (!changed && !this.runs.some((r) => r.unit === u)) continue;
        const list = this.wordsOf(u);
        const drawnOver = this.runs.filter((r) => r.unit === u).flatMap((r) => {
          const now = r.el.getBoundingClientRect();
          return r.words.map((w) => [w, now, r.words[0].now!] as const);
        });
        for (const w of list) {
          const over = drawnOver.find(([o]) => o.node === w.node && o.from === w.from);
          const at = over ? { ...over[0].now!, x: over[1].x + over[0].now!.x - over[2].x, y: over[1].y + over[0].now!.y - over[2].y } : this.place(w);
          if (at) w.was = { ...at, x: at.x + d.x, y: at.y + d.y };
        }
        words.set(u, list);
      }
    }
    const ghosts = [...near].filter((u) => u.kind === 'row' && !staying(u) && staying(u.up!)).map((u) => ({ el: this.ghostOf(u), at: was.get(u)! }));
    this.settle();

    // 2. The page as it will be.
    this.keep = keep;
    this.box.toggleAttribute('data-back', !all);
    this.holdColumns(!all);
    const leaving: Unit[] = [];
    /** What sinks, with everything in it: it is hidden only once it is gone. */
    const sinking = new Set<Unit>();
    const entering = new Set<Unit>();
    for (const u of this.ordered) {
      const stays = staying(u);
      if (stays) on.add(u);
      else on.delete(u);
      const back = this.going.get(u.el);
      if (back && stays) back.cancel(), this.gone(u.el);
      if (stays && !wasOn.has(u) && (!u.up || wasOn.has(u.up))) entering.add(u);
      if (!stays && u.up && sinking.has(u.up)) {
        sinking.add(u);
        continue;
      }
      if (!atOnce && !stays && wasOn.has(u) && (!u.up || on.has(u.up)) && u.kind !== 'row' && near.has(u)) {
        sinking.add(u);
        leaving.push(u);
        continue;
      }
      u.el.classList.toggle('is-rest', !stays && !this.going.has(u.el));
      u.bits?.forEach((bit, i) => bit.forEach((s) => s.classList.toggle('is-rest', !keep[u.first + i])));
    }
    for (const u of leaving) u.el.classList.add('is-going');
    const base = opened?.size ? Uint8Array.from(keep, (k, i) => (opened.has(i) ? 0 : k)) : keep;
    const fresh = this.putMarks(all && !opened?.size ? [] : restsOf(this.note, base), opened);

    // 3. The line that was looked at goes back to where it was.
    if (hold && this.scroller) {
      const by = this.lineOf(hold.piece).y - this.heightFor(hold);
      const top = this.scroller.scrollTop;
      if (Math.abs(by) > 0.3) this.scroller.scrollTop = top + by;
      const moved = this.scroller.scrollTop - top;
      for (const el of this.going.keys()) el.style.top = `${parseFloat(el.style.top) + moved}px`;
    }
    if (atOnce) return true;

    // 4. Where everything is now, and how far that is from where it was. All of it is read before anything is written, and
    // nothing starts to move until everything knows its way: one layout, however long the note.
    const now = new Map<Unit, Spot>();
    for (const u of on) now.set(u, spotOf(u.el.getBoundingClientRect()));
    for (const list of words.values()) for (const w of list) w.now = keep[w.piece] ? this.place(w) : undefined;
    // A mark comes in once the words round it are where they go.
    const late = [...new Set([...fresh, ...[...words.keys()].flatMap((u) => [...u.el.querySelectorAll<HTMLElement>('.x-lean-mark')])])].filter((el) => this.near(spotOf(el.getBoundingClientRect())));
    const ends = new Map<Unit, At>();
    if (onto) {
      let last = { x: 0, y: 0 };
      for (const u of units) {
        if (u.first === u.last && u.kind !== 'head') continue;
        const real = onto(u);
        const end = real && less({ ...real, w: 0, h: 0 }, leadOfUnit(u));
        ends.set(u, end ?? last);
        if (end && u.kind !== 'head') last = end;
      }
      for (const u of units) if (u.first === u.last && u.kind !== 'head') ends.set(u, ends.get(unitOf.find((x, i) => i >= u.from && !!x)!) ?? last);
    }
    const NONE = { x: 0, y: 0 };
    const offs = new Map<Unit, At>();
    /** The gap something sinks into, or opens from: the foot of what is before it, or the top of what is after. */
    const gap = (u: Unit, spots: Map<Unit, Spot>, there: (x: Unit) => boolean): number | undefined => {
      for (let i = u.from - 1; i >= 0; i--) {
        const x = unitOf[i];
        const s = x && there(x) && spots.get(x);
        if (s) return s.y + s.h;
      }
      for (let i = u.to; i < unitOf.length; i++) {
        const x = unitOf[i];
        const s = x && there(x) && spots.get(x);
        if (s) return s.y;
      }
      return undefined;
    };
    const starts: (() => void)[] = [];
    const move: Move = (el, frames) => void starts.push(() => this.moves.push(el.animate(frames, { duration: TIME, easing: EASE, fill: onto ? 'both' : 'backwards' })));
    for (const u of this.ordered) {
      if (!on.has(u)) continue;
      const a = was.get(u);
      const b = now.get(u)!;
      const up = u.up ? (offs.get(u.up) ?? NONE) : NONE;
      const end = less({ ...(ends.get(u) ?? NONE), w: 0, h: 0 }, (u.up && ends.get(u.up)) || NONE);
      if (entering.has(u)) {
        const g = (gap(u, was, (x) => wasOn.has(x)) ?? b.y) - b.y;
        offs.set(u, { x: 0, y: g });
        if (!this.near(b)) continue;
        const flat = u.kind === 'row' ? '' : ' scaleY(.02)';
        move(u.el, [{ transform: `translate(0, ${g - up.y}px)${flat}`, opacity: 0 }, { opacity: 0.25, offset: 0.4 }, { transform: `translate(${end.x}px, ${end.y}px)`, opacity: 1 }]);
        continue;
      }
      if (!a) {
        offs.set(u, up);
        continue;
      }
      const off = less(a, b);
      offs.set(u, off);
      if (!this.near(a) && !this.near(b)) continue;
      const rel = { x: off.x - up.x, y: off.y - up.y };
      if (Math.abs(rel.x) + Math.abs(rel.y) + Math.abs(end.x) + Math.abs(end.y) > 0.4) move(u.el, [{ transform: `translate(${rel.x}px, ${rel.y}px)` }, { transform: `translate(${end.x}px, ${end.y}px)` }]);
      if (u.kind === 'picture') this.sizePicture(u, a, b, move);
    }
    const sinks = leaving.map((u) => this.sink(u, was.get(u)!, gap(u, now, (x) => on.has(x)), u.up ? (offs.get(u.up) ?? NONE) : NONE));
    const page = this.words.getBoundingClientRect();
    for (const { el, at } of ghosts) starts.push(() => (Object.assign(el.style, { left: `${at.x - page.x}px`, top: `${at.y - page.y}px`, width: `${at.w}px` }), this.fade(el)));
    this.glide(words, offs, old, move, starts);
    for (const el of late) move(el, [{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1 }]);
    for (const start of [...sinks, ...starts]) start();

    await Promise.all(this.moves.map((a) => a.finished.catch(() => undefined)));
    if (mine !== this.turn) return false;
    if (!onto) this.settle();
    return true;
  }

  /** A picture that is made small, or whole again, goes from the one size to the other. */
  private sizePicture(u: Unit, a: Spot, b: Spot, move: Move): void {
    if (Math.abs(a.h - b.h) < 2) return;
    const img = u.el.querySelector('img');
    if (!img || !b.h) return;
    move(img, [{ transform: `scale(${a.h / b.h})` }, { transform: 'none' }]);
  }

  private fade(el: HTMLElement): void {
    const go = el.animate([{ opacity: 1 }, { opacity: 0, offset: 0.55 }, { opacity: 0 }], { duration: TIME, easing: EASE, fill: 'both' });
    void go.finished.then(() => el.remove(), () => el.remove());
  }

  /** A row can't leave its table and still look like one, so a copy of it fades where it stood. */
  private ghostOf(u: Unit): HTMLElement {
    const row = u.el as HTMLTableRowElement;
    const table = row.closest('table')!;
    const own = table.cloneNode(false) as HTMLTableElement;
    const copy = row.cloneNode(true) as HTMLTableRowElement;
    const cards = asCards(row);
    if (!cards) [...row.cells].forEach((c, i) => (copy.cells[i].style.width = `${c.getBoundingClientRect().width}px`));
    own.createTBody().append(copy);
    const ghost = cards ? document.createElement('div') : own;
    if (cards) ghost.className = 'nv-wordy';
    if (cards) ghost.append(own);
    ghost.classList.add('x-lean-ghost');
    ghost.setAttribute('aria-hidden', 'true');
    this.words.append(ghost);
    return ghost;
  }

  private holdColumns(hold: boolean): void {
    if (hold && !this.columns.size) {
      for (const u of this.units) {
        const table = u.kind === 'row' && u.el.closest('table');
        if (table && !this.columns.has(table) && !asCards(u.el)) this.columns.set(table, [...table.rows[0].cells].map((c) => c.getBoundingClientRect().width));
      }
      for (const [table, widths] of this.columns) {
        table.style.width = `${widths.reduce((a, b) => a + b, 0)}px`;
        table.style.tableLayout = 'fixed';
        [...table.rows[0].cells].forEach((c, i) => (c.style.width = `${widths[i]}px`));
      }
    } else if (!hold) {
      for (const table of this.columns.keys()) {
        Object.assign(table.style, { width: '', tableLayout: '' });
        for (const c of table.rows[0].cells) c.style.width = '';
      }
      this.columns.clear();
    }
  }

  /** What rests sinks into the gap it leaves, out of the way of what closes over it. */
  private sink({ el }: Unit, a: Spot, to: number | undefined, up: At): () => void {
    const base = (el.offsetParent ?? this.box).getBoundingClientRect();
    const at = { x: a.x - up.x, y: a.y - up.y };
    return () => {
      Object.assign(el.style, { left: `${at.x - base.x}px`, top: `${at.y - base.y}px`, width: `${a.w}px` });
      const go = el.animate([{ transform: 'none', opacity: 1 }, { opacity: 0, offset: 0.62 }, { transform: `translateY(${(to ?? a.y) - at.y}px) scaleY(.02)`, opacity: 0 }], { duration: TIME, easing: EASE, fill: 'both' });
      this.going.set(el, go);
      void go.finished.then(() => {
        if (this.going.get(el) !== go) return;
        go.cancel();
        this.gone(el);
        el.classList.add('is-rest');
      }, () => undefined);
    };
  }
  private gone(el: HTMLElement): void {
    this.going.delete(el);
    el.classList.remove('is-going');
    Object.assign(el.style, { left: '', top: '', width: '' });
  }

  /** The words of paragraphs that closed up: each run of them from its old line to its new one. */
  private glide(words: Map<Unit, Word[]>, offs: Map<Unit, At>, old: Uint8Array, move: Move, starts: (() => void)[]): void {
    const placed: { el: HTMLElement; at: Spot }[] = [];
    for (const [u, list] of words) {
      if (!this.on.has(u)) continue;
      const off = offs.get(u) ?? { x: 0, y: 0 };
      const host = u.bits!.flat()[0]?.closest<HTMLElement>('p, li, h1, h2, h3, h4, h5, h6') ?? u.el;
      let run: Word[] = [];
      const kind = (w: Word) => (w.now && w.was && old[w.piece] ? 'move' : w.now ? 'in' : w.was ? 'out' : '');
      const flush = () => {
        const all = run;
        const [first] = all;
        if (!first) return;
        run = [];
        const how = kind(first);
        const el = this.drawOver(all, host);
        const at = how === 'out' ? { ...first.was!, x: first.was!.x - off.x, y: first.was!.y - off.y } : first.now!;
        placed.push({ el, at });
        if (how === 'out') return void starts.push(() => this.fade(el));
        this.runs.push({ unit: u, el, words: all });
        if (how === 'in') return move(el, [{ opacity: 0 }, { opacity: 0.1, offset: 0.35 }, { opacity: 1 }]);
        const by = { x: first.was!.x - first.now!.x - off.x, y: first.was!.y - first.now!.y - off.y };
        // Words that go up to the end of another line cross the ones that make room for them: they go quietly.
        const over = Math.abs(by.y) > 4 && Math.abs(by.x) > 40;
        move(el, [{ transform: `translate(${by.x}px, ${by.y}px)` }, ...(over ? [{ opacity: 0.3, offset: 0.3 }] : []), { transform: 'none' }]);
      };
      let last: Word | undefined;
      const same = (a: Word, b: Word) => {
        const how = kind(a);
        if (how !== kind(b)) return false;
        const lineNow = !a.now || !b.now || Math.abs(a.now.y + a.now.h / 2 - b.now.y - b.now.h / 2) < 6;
        const lineWas = how === 'in' || Math.abs(a.was!.y + a.was!.h / 2 - b.was!.y - b.was!.h / 2) < 6;
        return lineNow && lineWas && (how !== 'move' || Math.abs(a.was!.x - a.now!.x - b.was!.x + b.now!.x) < 1);
      };
      for (const w of list) {
        if (!kind(w)) continue;
        if (last && !same(last, w)) flush();
        run.push(w);
        last = w;
      }
      flush();
      for (const span of u.bits!.flat()) {
        span.classList.add('is-held');
        this.held.push(span);
      }
    }
    // A run is put roughly where it goes, then by its own first letter exactly there.
    const offBy = placed.map(({ el, at }) => less(at, leadOf(el)));
    placed.forEach(({ el }, i) => {
      el.style.left = `${offBy[i].x}px`;
      el.style.top = `${offBy[i].y}px`;
    });
  }

  /** Words copied to lie over their paragraph, in the bold or the link they stand in. */
  private drawOver(run: readonly Word[], host: HTMLElement): HTMLElement {
    const a = run[0];
    const b = run.at(-1)!;
    range.setStart(a.node, a.from);
    range.setEnd(b.node, b.to);
    let inside: Node = range.cloneContents();
    const common = range.commonAncestorContainer;
    for (let el = common instanceof HTMLElement ? common : common.parentElement; el && el !== host && host.contains(el); el = el.parentElement) {
      if (el.classList.contains('x-lean-bit')) continue;
      const shell = el.cloneNode(false) as HTMLElement;
      shell.append(inside);
      inside = shell;
    }
    const over = document.createElement('span');
    over.className = 'x-lean-run';
    over.setAttribute('aria-hidden', 'true');
    over.append(inside);
    for (const el of over.querySelectorAll('.is-held, .is-rest')) el.classList.remove('is-held', 'is-rest');
    host.append(over);
    return over;
  }

  /** Everything where it belongs, at once. */
  private settle(): void {
    for (const a of this.moves) a.cancel();
    this.moves = [];
    for (const r of this.runs) r.el.remove();
    this.runs = [];
    for (const el of this.held) el.classList.remove('is-held');
    this.held = [];
  }

  stop(): void {
    this.turn++;
    this.settle();
    for (const [el, a] of this.going) {
      a.cancel();
      this.gone(el);
      el.classList.add('is-rest');
    }
  }
}
