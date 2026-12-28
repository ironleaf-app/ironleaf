// The hands on a drawn graph: letters that slide, a curve that is read where it is pressed, closer and further. The picture
// is the one the page already shows (read.ts); this draws the same thing again in the size it has, as it changes. Loaded
// the first time a graph is on show.

import { drawInside, graphWords, INKS, toPx, viewOf, type Frame, type View } from '../../../../shared/plot-draw';
import { lettersOf, readGraph, say, setLetter, type Graph, type Letter } from '../../../../shared/plot';
import { toStep } from '../../../../shared/number-look';
import { iconMarkup, type IconName } from '../../components/Icon';
import { graphHtml } from '../../../../shared/graph-html';

/** What the page lets a graph do: keep a letter's new value, or open its lines to be written. */
export interface GraphOwner {
  write?(source: string): void;
  open?(): void;
  /** Undo and Redo pressed with the keys on the graph: they are the note's. */
  undo?(redo: boolean): void;
}
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const graphs = new WeakMap<HTMLElement, LiveGraph>();

export function live(fig: HTMLElement, source: string, owner: GraphOwner): void {
  const had = graphs.get(fig);
  if (had) had.take(source, owner);
  else graphs.set(fig, new LiveGraph(fig, source, owner));
}

class LiveGraph {
  private g: Graph;
  private letters: Record<string, number>;
  private view: View;
  private frame: Frame = { width: 640, height: 340 };
  private svg: SVGSVGElement | null = null;
  private readonly said = document.createElement('p');
  /** The curve being read, and where. */
  private at: { curve: number; x: number } | null = null;
  private queued = 0;
  private held: { x: number; y: number; view: View; read: boolean } | null = null;

  constructor(private readonly fig: HTMLElement, private source: string, private owner: GraphOwner) {
    this.g = readGraph(source);
    this.letters = lettersOf(this.g);
    this.view = viewOf(this.g, this.letters);
    this.said.className = 'x-sums-read';
    this.said.setAttribute('role', 'status');
    this.build();
    new ResizeObserver(() => this.fit()).observe(fig);
    fig.addEventListener('keydown', (e) => {
      if (!(e.ctrlKey || e.metaKey) || !/^[zy]$/i.test(e.key) || !this.owner.undo) return;
      e.preventDefault();
      e.stopPropagation();
      this.owner.undo(e.shiftKey || e.key.toLowerCase() === 'y');
    });
  }
  take(source: string, owner: GraphOwner): void {
    this.owner = owner;
    if (source === this.source) return;
    const same = shape(readGraph(source)) === shape(this.g);
    this.source = source;
    this.g = readGraph(source);
    this.letters = lettersOf(this.g);
    if (same) return this.redraw();
    this.view = viewOf(this.g, this.letters);
    this.at = null;
    this.build();
  }

  private build(): void {
    this.fig.innerHTML = graphHtml(this.source, esc);
    this.svg = this.fig.querySelector('svg.x-sums-plot');
    this.said.textContent = '';
    if (this.svg) {
      const { svg } = this;
      svg.setAttribute('tabindex', '0');
      svg.addEventListener('pointerdown', (e) => this.down(e));
      svg.addEventListener('pointermove', (e) => this.move(e));
      for (const end of ['pointerup', 'pointercancel'] as const) svg.addEventListener(end, () => (this.held = null));
      svg.addEventListener('keydown', (e) => this.key(e));
      // The wheel is the page's until the graph has been pressed.
      svg.addEventListener('wheel', (e) => {
        if (document.activeElement !== svg && !e.ctrlKey) return;
        e.preventDefault();
        e.stopPropagation();
        this.zoom(e.deltaY > 0 ? 1.15 : 1 / 1.15, this.xAt(e), this.yAt(e));
      }, { passive: false });
      const tools = document.createElement('div');
      tools.className = 'x-sums-tools';
      tools.append(this.tool('zoomIn', 'Closer', () => this.zoom(1 / 1.4)), this.tool('zoomOut', 'Further out', () => this.zoom(1.4)), this.tool('fit', 'As it was', () => this.reset()));
      if (this.owner.open) tools.append(this.tool('pencil', 'Change its lines', () => this.owner.open?.()));
      this.fig.querySelector('.x-sums-draw')!.append(tools, this.said);
    } else if (this.owner.open) {
      const button = this.tool('pencil', 'Change its lines', () => this.owner.open?.());
      button.classList.add('is-lone');
      this.fig.prepend(button);
    }
    this.slides();
    this.fit();
  }
  private tool(icon: IconName, name: string, run: () => void): HTMLButtonElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'd-tool';
    b.title = name;
    b.setAttribute('aria-label', name);
    b.innerHTML = iconMarkup(icon);
    b.addEventListener('click', run);
    return b;
  }
  /** Each letter as something to slide, in place of its value in words. */
  private slides(): void {
    const row = this.fig.querySelector('.x-sums-names') ?? this.fig.querySelector('.x-sums-solved');
    this.fig.querySelectorAll('.x-sums-letter').forEach((x) => x.remove());
    if (!this.g.letters.length || !row) return;
    const box = document.createElement('div');
    box.className = 'x-sums-slides';
    for (const l of this.g.letters) box.append(this.slide(l));
    row.after(box);
  }
  private slide(l: Letter): HTMLElement {
    const label = document.createElement('label');
    const name = document.createElement('b');
    name.textContent = l.name;
    const range = document.createElement('input');
    range.className = 'pl-range';
    const step = 10 ** Math.floor(Math.log10((l.max - l.min) / 50) + 1e-9);
    Object.assign(range, { type: 'range', min: String(l.min), max: String(l.max), step: String(step), value: String(l.value) });
    range.setAttribute('aria-label', `${l.name}, from ${l.min} to ${l.max}`);
    if (!this.owner.write) label.title = 'Slide it to see what happens. Nothing is written.';
    const out = document.createElement('output');
    out.textContent = say(l.value);
    range.addEventListener('input', () => {
      this.letters[l.name] = toStep(Number(range.value), step);
      out.textContent = say(this.letters[l.name]);
      this.redraw();
    });
    range.addEventListener('change', () => {
      const next = setLetter(this.source, l.name, this.letters[l.name]);
      if (next !== this.source) this.owner.write?.(next);
    });
    label.append(name, range, out);
    return label;
  }

  private fit(): void {
    const width = Math.round(this.svg?.parentElement?.clientWidth ?? 0);
    if (!this.svg || !width) return;
    const height = Math.round(Math.min(420, Math.max(220, width * 0.52)));
    if (width === this.frame.width && height === this.frame.height && this.svg.dataset.fitted) return;
    this.frame = { width, height };
    this.svg.dataset.fitted = '';
    this.redraw();
  }
  private redraw(): void {
    cancelAnimationFrame(this.queued);
    this.queued = requestAnimationFrame(() => this.draw());
  }
  private draw(): void {
    const { svg, g, letters, view, frame } = this;
    if (svg) {
      svg.setAttribute('viewBox', `0 0 ${frame.width} ${frame.height}`);
      svg.setAttribute('aria-label', graphWords(g, letters, view));
      svg.innerHTML = drawInside(g, letters, view, frame) + this.reading();
    }
    if (g.curves.some((c) => c.solve)) {
      const next = document.createElement('div');
      next.innerHTML = graphHtml(g.letters.reduce((s, l) => setLetter(s, l.name, letters[l.name]), this.source), esc);
      const now = [...this.fig.querySelectorAll('.x-sums-solved')];
      [...next.querySelectorAll('.x-sums-solved')].forEach((n, i) => now[i]?.innerHTML !== n.innerHTML && now[i]?.replaceWith(n));
    }
  }

  // ── Reading a point ──

  private reading(): string {
    const { at, g, letters, view, frame } = this;
    const y = at ? g.curves[at.curve]?.at(at.x, letters) : undefined;
    if (!at || y === undefined || !Number.isFinite(y)) {
      this.said.textContent = '';
      return '';
    }
    const px = toPx(view, frame);
    this.said.textContent = `x ${say(at.x, 2)}, y ${say(y, 2)}`;
    return `<g class="x-sums-here"><path d="M${px.x(at.x)} 0V${frame.height}"/><circle data-ink="${at.curve % INKS}" cx="${px.x(at.x)}" cy="${Math.max(-9, Math.min(frame.height + 9, px.y(y)))}" r="5"/></g>`;
  }
  private xAt(e: MouseEvent): number {
    const r = this.svg!.getBoundingClientRect();
    return this.view.x[0] + ((e.clientX - r.left) / r.width) * (this.view.x[1] - this.view.x[0]);
  }
  private yAt(e: MouseEvent): number {
    const r = this.svg!.getBoundingClientRect();
    return this.view.y[1] - ((e.clientY - r.top) / r.height) * (this.view.y[1] - this.view.y[0]);
  }
  private down(e: PointerEvent): void {
    if (e.button !== 0) return;
    e.stopPropagation();
    this.svg!.setPointerCapture(e.pointerId);
    this.svg!.focus({ preventScroll: true });
    const [x, y] = [this.xAt(e), this.yAt(e)];
    const near = this.g.curves.map((c, i) => ({ i, far: this.farFrom(c.at.bind(c), x, y) })).filter((c) => c.far < 16).sort((a, b) => a.far - b.far)[0];
    this.held = { x: e.clientX, y: e.clientY, view: this.view, read: !!near };
    this.at = near ? { curve: near.i, x } : null;
    this.redraw();
  }
  /** How far a press is from a curve, in pixels, a steep one judged sideways as well. */
  private farFrom(at: (x: number, l: Record<string, number>) => number, x: number, y: number): number {
    const perX = (this.view.x[1] - this.view.x[0]) / this.frame.width;
    const perY = (this.view.y[1] - this.view.y[0]) / this.frame.height;
    let far = Infinity;
    for (let i = -14; i <= 14; i += 2) far = Math.min(far, Math.hypot(i, (at(x + i * perX, this.letters) - y) / perY) || Infinity);
    return far;
  }
  private move(e: PointerEvent): void {
    const { held } = this;
    if (!held) return;
    if (held.read && this.at) this.at = { ...this.at, x: this.xAt(e) };
    else {
      const [w, h] = [held.view.x[1] - held.view.x[0], held.view.y[1] - held.view.y[0]];
      const [dx, dy] = [((e.clientX - held.x) / this.svg!.clientWidth) * w, ((e.clientY - held.y) / this.svg!.clientHeight) * h];
      this.view = { x: [held.view.x[0] - dx, held.view.x[1] - dx], y: [held.view.y[0] + dy, held.view.y[1] + dy] };
    }
    this.redraw();
  }

  // ── Closer, further, along ──

  private zoom(by: number, x = (this.view.x[0] + this.view.x[1]) / 2, y = (this.view.y[0] + this.view.y[1]) / 2): void {
    const [w, h] = [(this.view.x[1] - this.view.x[0]) * by, (this.view.y[1] - this.view.y[0]) * by];
    if (w < 1e-6 || w > 1e9 || h < 1e-9 || h > 1e12) return;
    const about = (r: [number, number], c: number): [number, number] => [c - (c - r[0]) * by, c + (r[1] - c) * by];
    this.view = { x: about(this.view.x, x), y: about(this.view.y, y) };
    this.redraw();
  }
  private reset(): void {
    this.view = viewOf(this.g, this.letters);
    this.at = null;
    this.redraw();
  }
  private key(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const [w, h] = [this.view.x[1] - this.view.x[0], this.view.y[1] - this.view.y[0]];
    const pan = (x: number, y: number) => (this.view = { x: [this.view.x[0] + x * w, this.view.x[1] + x * w], y: [this.view.y[0] + y * h, this.view.y[1] + y * h] });
    const { at, g } = this;
    const on = (by: number) => (this.at = { curve: at!.curve, x: at!.x + (by * w) / (e.shiftKey ? 400 : 80) });
    const does: Record<string, () => unknown> = {
      '+': () => this.zoom(1 / 1.4),
      '=': () => this.zoom(1 / 1.4),
      '-': () => this.zoom(1.4),
      '0': () => this.reset(),
      ArrowLeft: () => (at ? on(-1) : pan(-0.08, 0)),
      ArrowRight: () => (at ? on(1) : pan(0.08, 0)),
      ArrowUp: () => (at ? (this.at = { ...at, curve: (at.curve + 1) % g.curves.length }) : pan(0, 0.08)),
      ArrowDown: () => (at ? (this.at = { ...at, curve: (at.curve + g.curves.length - 1) % g.curves.length }) : pan(0, -0.08)),
      Enter: () => (this.at = at ? null : { curve: 0, x: (this.view.x[0] + this.view.x[1]) / 2 }),
      Escape: () => (at ? (this.at = null) : this.svg!.blur()),
    };
    if (!Object.hasOwn(does, e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    does[e.key]();
    this.redraw();
  }
}

/** What a graph is, but for its letters' values: those can change without it starting again. */
const shape = (g: Graph): string => JSON.stringify([g.curves.map((c) => c.said), g.letters.map((l) => [l.name, l.min, l.max]), g.x, g.y, g.wrong]);
