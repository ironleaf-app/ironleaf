// The lasso: strokes picked up off the page, to be moved, copied, given another colour or rubbed out.

import type { Box } from '../../../../shared/ink-layout';
import { frameOf } from '../../../../shared/ink-outline';
import { MARKER_INKS, newGroupId, PEN_INKS, type Dot, type InkGroup, type Stroke } from '../../../../shared/note-ink';
import type { XY } from '../../../../shared/tidy-shape';
import type { Board } from './board';
import { byOf, drawingAt, emOf, groupOf, looseOf, without, type Loose } from './loose';
import { setPen } from './pen';
import { inside } from './shapes';

let copied: Loose[] = [];

export class Lasso {
  /** The frame round what is held. */
  readonly frame = document.createElement('div');
  /** The strokes it holds, by group. */
  held = new Map<string, Set<number>>();
  carrying: { from: XY; by: XY } | null = null;

  constructor(
    private board: Board,
    private changed: () => void,
  ) {
    this.frame.className = 'x-pen-frame';
    this.frame.hidden = true;
  }
  private get em(): number {
    return emOf(this.board.page.scroller);
  }
  private get by(): XY {
    return byOf(this.board.page.scroller);
  }
  /** How many strokes. */
  get size(): number {
    return [...this.held.values()].reduce((n, some) => n + some.size, 0);
  }

  choose(round: XY[]): void {
    this.held.clear();
    const f = frameOf([{ dots: round.map(([x, y]): Dot => [x, y, 0]) }]);
    if (Math.max(f.right - f.left, f.bottom - f.top) < 8) {
      // A press on a drawing takes all of it.
      const id = drawingAt(this.board, round[0][0], round[0][1], this.em * 0.8);
      if (id) this.held.set(id, new Set(this.board.drawn.get(id)!.group.strokes.keys()));
    } else
      for (const id of this.board.drawn.keys()) for (const s of this.board.strokesOf(id)) {
        if (s.dots.filter(([x, y]) => inside(round, x, y)).length < s.dots.length * 0.55) continue;
        this.held.set(id, (this.held.get(id) ?? new Set()).add(s.stroke));
      }
    this.show();
  }
  holdAll(): void {
    this.held = new Map([...this.board.drawn].map(([id, d]) => [id, new Set(d.group.strokes.keys())]));
    setPen({ tool: 'lasso' });
    this.show();
  }
  letGo(): void {
    if (!this.held.size) return;
    this.held.clear();
    this.show();
  }
  private loose(): Loose[][] {
    return [...this.held].map(([id, some]) => looseOf(this.board, id, some)).filter((l) => l.length);
  }
  private box(): Box | null {
    const all = this.loose().flat();
    return all.length ? frameOf(all) : null;
  }
  /** The frame round what is held, where it is now. */
  show(): void {
    const box = this.box();
    this.frame.hidden = !box;
    if (box) {
      const [bx, by] = this.by;
      const pad = 8;
      Object.assign(this.frame.style, { left: `${box.left - bx - pad}px`, top: `${box.top - by - pad}px`, width: `${box.right - box.left + pad * 2}px`, height: `${box.bottom - box.top + pad * 2}px` });
    }
    this.changed();
  }
  inFrame(x: number, y: number): boolean {
    const b = this.frame.hidden ? null : this.frame.getBoundingClientRect();
    return !!b && x >= b.left && x <= b.right && y >= b.top && y <= b.bottom;
  }
  lift(e: PointerEvent): void {
    this.carrying = { from: [e.clientX, e.clientY], by: [0, 0] };
  }
  carry(x: number, y: number): void {
    const c = this.carrying!;
    c.by = [x - c.from[0], y - c.from[1]];
    const at = `translate(${c.by[0]}px, ${c.by[1]}px)`;
    this.frame.style.transform = at;
    this.shift(c.by);
  }
  /** Shows what is held a little way off, and nothing else of its drawings. */
  private shift(by: XY | null): void {
    for (const [id, some] of this.held) this.board.drawn.get(id)?.pieces.forEach((p, i, all) => {
      [...(this.board.svgs(id)[i]?.children ?? [])].forEach((path, n) => {
        if (all.length > 1 || some.has(n)) (path as SVGPathElement).style.transform = by ? `translate(${by[0] / p.across}px, ${by[1] / p.down}px)` : '';
      });
    });
  }
  drop(): void {
    const c = this.carrying!;
    this.carrying = null;
    this.frame.style.transform = '';
    this.shift(null);
    if (Math.hypot(...c.by) > 2) this.move(...c.by);
  }

  /** The held strokes put down again, changed: each drawing's own strokes stay together. */
  private again(change: (s: Loose) => Loose, keep = false): void {
    const { ink } = this.board;
    const out: InkGroup[] = [];
    const put: InkGroup[] = [];
    const next = new Map<string, Set<number>>();
    for (const [id, some] of this.held) {
      const one = this.board.drawn.get(id);
      const strokes = looseOf(this.board, id, some).map(change);
      const made = strokes.length ? groupOf(this.board, strokes, undefined, one?.group.heard) : null;
      if (!one || !made) continue;
      if (!keep) {
        out.push(one.group);
        const left = without(this.board, one.group, some);
        if (left) put.push(left);
      }
      put.push(made);
      next.set(made.id, new Set(made.strokes.keys()));
    }
    if (!put.length) return;
    ink.change(out, put);
    this.held = next;
    this.board.now();
    this.show();
  }
  move(x: number, y: number): void {
    this.again((s) => ({ ...s, dots: s.dots.map(([a, b, p]): Dot => [a + x, b + y, p]) }));
  }
  copy(): void {
    copied = this.loose().flat();
    const by = this.em * 1.2;
    this.again((s) => ({ ...s, dots: s.dots.map(([a, b, p]): Dot => [a + by, b + by, p]) }), true);
  }
  inkIn(ink: string): void {
    const { ink: all } = this.board;
    const known = (s: Stroke): boolean => (s.tool === 'highlighter' ? MARKER_INKS : (PEN_INKS as readonly string[])).some((i) => i === ink);
    const next = new Map<string, Set<number>>();
    const pairs = [...this.held].flatMap(([id, some]) => {
      const one = this.board.drawn.get(id);
      if (!one) return [];
      const group: InkGroup = { ...one.group, id: newGroupId(), tie: all.found.get(id)?.tie ?? one.group.tie, strokes: one.group.strokes.map((s, i) => (some.has(i) && known(s) ? { ...s, ink } : s)) };
      next.set(group.id, some);
      return [[one.group, group] as const];
    });
    if (!pairs.length) return;
    all.change(pairs.map((p) => p[0]), pairs.map((p) => p[1]));
    this.held = next;
    this.board.now();
    this.show();
  }
  rub(): void {
    const pairs = [...this.held].flatMap(([id, some]) => {
      const group = this.board.drawn.get(id)?.group;
      return group ? [[group, without(this.board, group, some)] as const] : [];
    });
    this.held.clear();
    if (pairs.length) this.board.ink.change(pairs.map((p) => p[0]), pairs.flatMap((p) => p[1] ?? []));
    this.board.now();
    this.show();
  }
  paste(): void {
    if (!copied.length) return;
    const by = this.em * 1.2;
    const group = groupOf(this.board, copied.map((s) => ({ ...s, dots: s.dots.map(([a, b, p]): Dot => [a + by, b + by, p]) })));
    if (!group) return;
    copied = copied.map((s) => ({ ...s, dots: s.dots.map(([a, b, p]): Dot => [a + by, b + by, p]) }));
    this.board.ink.change([], [group]);
    this.board.now();
    this.held = new Map([[group.id, new Set(group.strokes.keys())]]);
    setPen({ tool: 'lasso' });
    this.show();
  }
  /** Kept to be put down elsewhere. */
  keep(): void {
    copied = this.loose().flat();
  }
}
