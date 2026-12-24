// Where the paper lies under the window: moving and zooming write one transform to the paper and one to its dots, once a
// frame. Nothing is drawn again for it; whoever needs to know (what is pinned to a card, which cards to draw) listens.

import { bounds, openingView, viewFor, type Rect } from '../../../views/canvas/geometry';
import { between, clampZoom, easeOut, zoomAround, type View } from '../../../views/canvas/navigation';
import type { Point } from './look';

const DOTS = 40;

export class Viewer {
  at: View = { x: 0, y: 0, k: 1 };
  size = { width: 1000, height: 700 };
  surface: HTMLElement | null = null;
  private sized: HTMLElement | null = null;
  private world: HTMLElement | null = null;
  private dots: HTMLElement | null = null;
  /** The zoom the dots were last painted at. */
  private dotsAt = 0;
  private frame = 0;
  private still: ReturnType<typeof setTimeout> | undefined;
  private painted = 0;
  private easing: { id: number; to: View } | null = null;
  /** Shows the same things again: kept from when they were last fitted until the paper is moved. */
  private again: (() => void) | null = null;
  private heard = new Set<(settled: boolean) => void>();

  /** `room`: how much is left round what is fitted. */
  constructor(private readonly room = 80) {}

  attach(surface: HTMLElement, world: HTMLElement, dots: HTMLElement): () => void {
    Object.assign(this, { surface, world, dots, dotsAt: 0 });
    const measure = () => {
      const [w, h] = [surface.clientWidth, surface.clientHeight];
      // What was in the middle stays there when the sheet is made wider or narrower.
      if (surface === this.sized) this.at = { ...this.at, x: this.at.x + (w - this.size.width) / 2, y: this.at.y + (h - this.size.height) / 2 };
      this.sized = surface;
      this.size = { width: w, height: h };
      this.dotsAt = 0;
      if (this.again && !this.easing) this.again();
      this.ask();
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(surface);
    return () => {
      ro.disconnect();
      this.halt();
      cancelAnimationFrame(this.frame);
      this.frame = 0;
      clearTimeout(this.still);
      this.surface = this.world = this.dots = null;
    };
  }

  /** Called on every frame that moves, and once more when it has come to rest. */
  on(fn: (settled: boolean) => void): () => void {
    this.heard.add(fn);
    return () => void this.heard.delete(fn);
  }

  halt() {
    if (this.easing) cancelAnimationFrame(this.easing.id);
    this.easing = null;
  }

  set(next: View | ((v: View) => View), eased = false, around?: Point) {
    const going = this.easing?.to;
    this.halt();
    this.again = null;
    if (!eased) {
      this.at = typeof next === 'function' ? next(this.at) : next;
      this.ask();
      return;
    }
    const from = this.at;
    const to = typeof next === 'function' ? next(going ?? from) : next;
    const at = around ?? { x: this.size.width / 2, y: this.size.height / 2 };
    const t0 = performance.now();
    const step = (t: number) => {
      const e = easeOut((t - t0) / 260);
      this.at = between(from, to, e, at);
      this.paint();
      this.easing = e < 1 ? { id: requestAnimationFrame(step), to } : null;
    };
    this.easing = { id: requestAnimationFrame(step), to };
  }

  private ask() {
    if (!this.frame) this.frame = requestAnimationFrame(this.paint);
  }

  private paint = () => {
    this.frame = 0;
    const { world, dots, surface } = this;
    if (!world || !dots || !surface) return;
    const { x, y, k } = this.at;
    surface.toggleAttribute('data-moving', true);
    world.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${k})`;
    const seen = Math.max(0, Math.min(1, (k - 0.32) / 0.45));
    dots.style.opacity = String(seen);
    if (seen) {
      let r = k / this.dotsAt;
      if (!this.dotsAt || r < 0.5 || r > 2) {
        this.dotsAt = k;
        r = 1;
        dots.style.backgroundSize = `${DOTS * k}px ${DOTS * k}px`;
      }
      const step = DOTS * k;
      dots.style.transform = `translate3d(${(x % step) - step * 1.5}px, ${(y % step) - step * 1.5}px, 0) scale(${r})`;
    }
    this.heard.forEach((fn) => fn(false));
    clearTimeout(this.still);
    // Come to rest after a pause of 150 ms; on a slow machine frames can be further apart than that, so it waits for two.
    const gap = performance.now() - this.painted;
    this.painted += gap;
    this.still = setTimeout(this.rest, gap < 400 ? Math.max(150, gap * 2.5) : 150);
  };

  private rest = () => {
    this.surface?.toggleAttribute('data-moving', false);
    if (this.dots && this.dotsAt !== this.at.k) {
      const step = DOTS * this.at.k;
      this.dotsAt = this.at.k;
      this.dots.style.backgroundSize = `${step}px ${step}px`;
      this.dots.style.transform = `translate3d(${(this.at.x % step) - step * 1.5}px, ${(this.at.y % step) - step * 1.5}px, 0)`;
    }
    this.heard.forEach((fn) => fn(true));
  };

  toWorld(clientX: number, clientY: number): Point {
    const r = this.surface!.getBoundingClientRect();
    return { x: (clientX - r.left - this.at.x) / this.at.k, y: (clientY - r.top - this.at.y) / this.at.k };
  }
  centre = (): Point => ({ x: (this.size.width / 2 - this.at.x) / this.at.k, y: (this.size.height / 2 - this.at.y) / this.at.k });

  /** What of the paper shows, with some more round it (`more`: how many windows on each side). */
  seen(more = 0): Rect {
    const { x, y, k } = this.at;
    const { width: w, height: h } = this.size;
    return { x: (-x - w * more) / k, y: (-y - h * more) / k, width: (w * (1 + 2 * more)) / k, height: (h * (1 + 2 * more)) / k };
  }

  fit(things: Rect[], eased = false, most = 1.2) {
    this.set(things.length ? viewFor(bounds(things), this.size, most, this.room) : { x: this.size.width / 2, y: this.size.height / 2, k: 1 }, eased);
    this.again = () => this.fit(things, false, most);
  }
  /** The first look: all of it when its words can still be read, else readable from its top left. */
  open(things: Rect[]) {
    if (!things.length) return this.fit([]);
    this.set(openingView(bounds(things), this.size, 0.6));
    this.again = () => this.open(things);
  }
  zoom(factor: number, clientX?: number, clientY?: number, eased = false) {
    const r = clientX === undefined ? null : this.surface!.getBoundingClientRect();
    const at = r ? { x: clientX! - r.left, y: clientY! - r.top } : { x: this.size.width / 2, y: this.size.height / 2 };
    this.set((v) => zoomAround(v, factor, at), eased, at);
  }
  zoomTo(k: number) {
    this.zoom(clampZoom(k) / (this.easing?.to.k ?? this.at.k), undefined, undefined, true);
  }
  pan(dx: number, dy: number, eased = false) {
    this.set((v) => ({ ...v, x: v.x + dx, y: v.y + dy }), eased);
  }
}
