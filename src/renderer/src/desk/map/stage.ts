// The map under your hands: moving over it, coming closer, pointing, choosing, and the keys that do the same. It draws
// when something changes and is otherwise still.

import { TYPE_COLORS, type TypeColor } from '../../../../shared/note-types';
import { onWorn } from '../../lib/wear';
import { drawMap, markSize, onLand, type Ink, type Marks, type Scene, type Shown, type View } from './draw';

export interface StageCalls {
  onChoose(id: string | null, to: boolean): void;
  onOpen(id: string, beside: boolean): void;
  onMenu(id: string, e: MouseEvent): void;
  onMoved(id: string, x: number, y: number): void;
}

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = (t: number) => 1 - (1 - t) ** 3;

export class Stage {
  private readonly ctx: CanvasRenderingContext2D;
  private scene: Scene | null = null;
  private view: View = { x: 0, y: 0, k: 1 };
  private marks: Marks = { at: null, on: null, route: null, found: null };
  private ink!: Ink;
  private shown: Shown[] = [];
  private w = 0;
  private h = 0;
  /** Room on the right that something stands over. */
  private side = 0;
  private frame = 0;
  private flight: { from: View; to: View; start: number; ms: number } | null = null;
  private readonly undo: (() => void)[] = [];
  /** What the view keeps to while the sheet changes size: all of it, these notes, or wherever the person left it. */
  private held: 'all' | string[] | null = 'all';
  /** Where the view was before it went to what was asked for. */
  private before: { view: View; held: 'all' | string[] | null } | null = null;
  private low = 0.1;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly calls: StageCalls,
  ) {
    this.ctx = canvas.getContext('2d')!;
    this.dip();
    const size = new ResizeObserver(() => this.fitTo());
    size.observe(canvas.parentElement!);
    this.undo.push(() => size.disconnect(), onWorn(() => (this.dip(), this.draw())), () => cancelAnimationFrame(this.frame));
    this.listen();
  }

  dispose(): void {
    for (const u of this.undo) u();
  }

  /** What the nine colours come out as in the look that is worn. */
  get inks(): Ink['tints'] {
    return this.ink.tints;
  }

  /** The colours of the day. */
  private dip(): void {
    const css = getComputedStyle(document.documentElement);
    const c = (name: string) => css.getPropertyValue(name).trim();
    // The nine inks are worked out from the look's own (css/map.css), so they are asked for as they come out.
    const swatch = this.canvas.parentElement!.appendChild(document.createElement('i'));
    const tints = Object.fromEntries(TYPE_COLORS.map((name) => ((swatch.style.color = `var(--m-${name})`), [name, getComputedStyle(swatch).color])));
    swatch.remove();
    this.ink = { ink: c('--ink'), ink2: c('--ink-2'), ink3: c('--ink-3'), ink4: c('--ink-4'), rule: c('--rule'), rule2: c('--rule-2'), sheet: c('--sheet'), land: c('--sheet-2'), high: c('--sheet-3'), leaf: c('--leaf'), wash: c('--wash'), red: c('--red'), head: c('--head'), fact: c('--fact'), tints };
  }

  private fitTo(): void {
    const box = this.canvas.parentElement!;
    const w = box.clientWidth;
    const h = box.clientHeight;
    if (!w || !h || (w === this.w && h === this.h)) return;
    const dpr = Math.min(2.5, window.devicePixelRatio || 1);
    // The middle stays the middle when the sheet changes width.
    if (this.w && !this.held) {
      this.view.x += (w - this.w) / 2;
      this.view.y += (h - this.h) / 2;
    }
    this.w = w;
    this.h = h;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.low = Math.min(0.5, this.whole().k * 0.7);
    this.keep();
  }

  /** Back to what the view was showing, at the size the sheet has now. */
  private keep(): void {
    if (this.held) this.to(this.whole(this.held === 'all' ? undefined : this.held), false);
    else this.now();
  }

  set(scene: Scene): void {
    this.scene = scene;
    this.low = Math.min(0.5, this.whole().k * 0.7);
    if (this.held === 'all') this.keep();
    else this.draw();
  }

  /** The ink each note is drawn in. */
  tint(of: ReadonlyMap<string, TypeColor>): void {
    for (const n of this.scene?.notes ?? []) n.tint = of.get(n.id);
    this.draw();
  }

  mark(next: Partial<Marks>): void {
    this.marks = { ...this.marks, ...next };
    this.draw();
  }

  /** Something stands over the right-hand side: what is looked at keeps to the left of it. */
  beside(px: number): void {
    if (px === this.side) return;
    this.side = px;
    if (Array.isArray(this.held)) this.keep();
  }

  draw(): void {
    if (!this.frame) this.frame = requestAnimationFrame((t) => this.tick(t));
  }

  private tick(t: number): void {
    this.frame = 0;
    if (this.flight) {
      const { from, to, start, ms } = this.flight;
      const p = Math.min(1, (t - start) / ms);
      const e = ease(Math.max(0, p));
      // Closer and further by equal steps, about the point both views share.
      const k = from.k * (to.k / from.k) ** e;
      const share = Math.abs(to.k - from.k) < 1e-4 ? e : (k - from.k) / (to.k - from.k);
      const mid = (a: number, b: number, half: number) => {
        const was = (half - a) / from.k;
        const will = (half - b) / to.k;
        const s = Math.abs(to.k - from.k) < 1e-4 ? e : (share * to.k) / k;
        return half - (was + (will - was) * s) * k;
      };
      this.view = { x: mid(from.x, to.x, this.w / 2), y: mid(from.y, to.y, this.h / 2), k };
      if (p >= 1) {
        this.view = { ...to };
        this.flight = null;
      } else this.draw();
    }
    this.now();
  }

  private now(): void {
    if (this.scene && this.w) this.shown = drawMap(this.ctx, this.w, this.h, this.scene, this.view, this.marks, this.ink);
  }

  private to(view: View, move = true): void {
    if (!move || still()) {
      this.view = view;
      this.flight = null;
      this.now();
      return;
    }
    this.flight = { from: { ...this.view }, to: view, start: performance.now(), ms: 420 };
    this.draw();
  }

  /** What the key's strip covers at the foot of a narrow sheet. */
  private strip(): number {
    const high = this.canvas.parentElement?.querySelector<HTMLElement>('.m-strip')?.offsetHeight;
    return high ? high + 12 : 0;
  }

  /** The view that shows these notes, or all of them. */
  private whole(ids?: Iterable<string>): View {
    const s = this.scene;
    if (!s || !this.w) return this.view;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const id of ids ?? s.layout.at.keys()) {
      const p = s.layout.at.get(id);
      const n = s.by.get(id);
      if (!p || !n) continue;
      x0 = Math.min(x0, p.x - 14);
      y0 = Math.min(y0, p.y - 20);
      x1 = Math.max(x1, p.x + n.w + 16);
      y1 = Math.max(y1, p.y + 20);
    }
    if (x0 > x1) return this.view;
    // The whole map has the names of its regions in sight too.
    for (const p of ids ? [] : s.places.filter(onLand)) {
      x0 = Math.min(x0, p.x);
      y0 = Math.min(y0, p.y);
      x1 = Math.max(x1, p.x + p.w);
      y1 = Math.max(y1, p.y + p.h);
    }
    const w = this.w - this.side;
    const h = this.h - this.strip();
    const pad = Math.min(56, w * 0.07);
    const k = Math.min((w - pad * 2) / (x1 - x0), (h - pad * 1.5) / (y1 - y0), ids ? 1.25 : 1.05);
    return { k, x: w / 2 - ((x0 + x1) / 2) * k, y: h / 2 - ((y0 + y1) / 2) * k };
  }

  home(move = true): void {
    this.held = 'all';
    this.to(this.whole(), move);
  }

  see(ids: Iterable<string>, move = true): void {
    this.held = [...ids];
    this.to(this.whole(this.held), move);
  }

  /** Goes to what was asked for; with nothing asked for any more, back to where it was, unless it has been moved since. */
  only(ids: ReadonlySet<string> | null): void {
    if (ids?.size) {
      this.before ??= { view: this.flight?.to ?? this.view, held: this.held };
      this.see(ids);
    } else if (!ids && this.before) {
      const { view, held } = this.before;
      this.before = null;
      if (!this.held) return;
      this.held = held;
      this.to(held ? this.whole(held === 'all' ? undefined : held) : view);
    }
  }

  closer(by: number, x = (this.w - this.side) / 2, y = this.h / 2, move = true): void {
    this.held = null;
    const base = this.flight?.to ?? this.view;
    const k = Math.max(this.low, Math.min(2.4, base.k * by));
    const f = k / base.k;
    this.to({ k, x: x - (x - base.x) * f, y: y - (y - base.y) * f }, move);
  }

  private pan(dx: number, dy: number): void {
    this.held = null;
    this.flight = null;
    this.view = { ...this.view, x: this.view.x + dx, y: this.view.y + dy };
    this.draw();
  }

  /** The note at a point: its name, or its mark with some room about it. */
  private hit(x: number, y: number): string | null {
    for (const s of this.shown) if (x >= s.x - 5 && x <= s.x + s.w + 4 && y >= s.y - 2 && y <= s.y + s.h + 2) return s.id;
    let best: string | null = null;
    let gap = 15;
    for (const n of this.scene?.notes ?? []) {
      const p = this.scene!.layout.at.get(n.id)!;
      const d = Math.hypot(p.x * this.view.k + this.view.x - x, p.y * this.view.k + this.view.y - y) - markSize(n);
      if (d < gap) {
        gap = d;
        best = n.id;
      }
    }
    return best;
  }

  private listen(): void {
    const el = this.canvas;
    const on = <K extends keyof HTMLElementEventMap>(type: K, fn: (e: HTMLElementEventMap[K]) => void, opts?: AddEventListenerOptions) => {
      el.addEventListener(type, fn, opts);
      this.undo.push(() => el.removeEventListener(type, fn, opts));
    };
    const spot = (e: MouseEvent) => {
      const r = el.getBoundingClientRect();
      return { x: ((e.clientX - r.left) * this.w) / r.width, y: ((e.clientY - r.top) * this.h) / r.height };
    };
    let down: { x: number; y: number; id: string | null; moved: boolean; vx: number; vy: number; t: number } | null = null;

    on('pointerdown', (e) => {
      if (e.button !== 0) return;
      const p = spot(e);
      down = { ...p, id: this.hit(p.x, p.y), moved: false, vx: 0, vy: 0, t: e.timeStamp };
      el.setPointerCapture(e.pointerId);
    });
    on('pointermove', (e) => {
      const p = spot(e);
      if (!down) {
        const id = this.hit(p.x, p.y);
        if (id !== this.marks.at) {
          el.style.cursor = id ? 'pointer' : '';
          this.mark({ at: id });
        }
        return;
      }
      const dx = p.x - down.x;
      const dy = p.y - down.y;
      if (!down.moved && Math.hypot(dx, dy) < 4) return;
      down.moved = true;
      el.style.cursor = 'grabbing';
      const dt = Math.max(1, e.timeStamp - down.t);
      if (down.id && this.scene) {
        const at = this.scene.layout.at.get(down.id)!;
        this.scene.layout.at.set(down.id, { x: at.x + dx / this.view.k, y: at.y + dy / this.view.k });
        this.draw();
      } else this.pan(dx, dy);
      Object.assign(down, { x: p.x, y: p.y, vx: dx / dt, vy: dy / dt, t: e.timeStamp });
    });
    const up = (e: PointerEvent) => {
      if (!down) return;
      const was = down;
      down = null;
      el.style.cursor = was.id ? 'pointer' : '';
      if (!was.moved) return this.calls.onChoose(was.id, e.shiftKey);
      if (was.id && this.scene) {
        const at = this.scene.layout.at.get(was.id)!;
        return this.calls.onMoved(was.id, Math.round(at.x), Math.round(at.y));
      }
      // It slides a little and stops, like paper.
      if (e.timeStamp - was.t > 60 || still()) return;
      let { vx, vy } = was;
      let last = performance.now();
      const slide = (t: number) => {
        const dt = Math.min(34, t - last);
        last = t;
        if (down || this.flight || Math.hypot(vx, vy) < 0.02) return;
        this.pan(vx * dt, vy * dt);
        vx *= 0.9 ** (dt / 16);
        vy *= 0.9 ** (dt / 16);
        requestAnimationFrame(slide);
      };
      requestAnimationFrame(slide);
    };
    on('pointerup', up);
    on('pointercancel', () => (down = null));
    on('pointerleave', () => !down && this.marks.at && this.mark({ at: null }));
    on('dblclick', (e) => {
      const p = spot(e);
      const id = this.hit(p.x, p.y);
      if (id) this.calls.onOpen(id, e.ctrlKey || e.metaKey);
      else this.closer(1.7, p.x, p.y);
    });
    on('contextmenu', (e) => {
      const p = spot(e);
      const id = this.hit(p.x, p.y);
      if (!id) return;
      e.preventDefault();
      this.calls.onMenu(id, e);
    });
    on('wheel', (e) => {
      e.preventDefault();
      if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return this.pan(-(e.deltaX || e.deltaY), e.shiftKey ? 0 : -e.deltaY);
      const p = spot(e);
      const lines = e.deltaMode === 1 ? 32 : 1;
      this.closer(Math.exp(-Math.max(-120, Math.min(120, e.deltaY * lines)) * (e.ctrlKey ? 0.01 : 0.0024)), p.x, p.y, false);
    }, { passive: false });
    on('keydown', (e) => this.key(e));
  }

  private key(e: KeyboardEvent): void {
    const s = this.scene;
    if (!s || e.altKey) return;
    const on = this.marks.on;
    const dir = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.key];
    if (dir) {
      e.preventDefault();
      // From nothing: the note nearest the middle. Then the nearest one that way.
      const from = on ? s.layout.at.get(on)! : { x: ((this.w - this.side) / 2 - this.view.x) / this.view.k, y: (this.h / 2 - this.view.y) / this.view.k };
      let best: string | null = null;
      let cost = Infinity;
      for (const n of s.notes) {
        if (n.id === on) continue;
        const p = s.layout.at.get(n.id)!;
        const along = (p.x - from.x) * dir[0] + (p.y - from.y) * dir[1];
        const off = Math.abs((p.x - from.x) * dir[1]) + Math.abs((p.y - from.y) * dir[0]);
        if (on && along <= 2) continue;
        const c = on ? along + off * 2.2 : Math.hypot(p.x - from.x, p.y - from.y);
        if (c < cost) {
          cost = c;
          best = n.id;
        }
      }
      if (best) this.calls.onChoose(best, false);
      return;
    }
    if (e.key === 'Enter' && on) this.calls.onOpen(on, e.ctrlKey || e.metaKey);
    else if (e.key === '+' || e.key === '=') this.closer(1.35);
    else if (e.key === '-') this.closer(1 / 1.35);
    else if (e.key === '0' && !e.ctrlKey) this.home();
    else if (e.key === 'Escape' && on) this.calls.onChoose(null, false);
    else return;
    e.preventDefault();
    e.stopPropagation();
  }

  /** Moves only as far as it takes to have a note well in sight. */
  bring(id: string): void {
    const p = this.scene?.layout.at.get(id);
    if (!p) return;
    this.held = null;
    const base = this.flight?.to ?? this.view;
    const k = Math.max(base.k, 0.8);
    const w = this.w - this.side;
    let x = p.x * k + (w / 2 - ((w / 2 - base.x) / base.k) * k);
    let y = p.y * k + (this.h / 2 - ((this.h / 2 - base.y) / base.k) * k);
    const goX = Math.max(w * 0.16, Math.min(w * 0.72, x));
    const goY = Math.max(this.h * 0.18, Math.min(this.h * 0.82, y));
    if (k === base.k && goX === x && goY === y) return;
    x = goX - p.x * k;
    y = goY - p.y * k;
    this.to({ k, x, y });
  }
}
