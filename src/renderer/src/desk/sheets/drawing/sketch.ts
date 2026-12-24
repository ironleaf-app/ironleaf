// One open drawing: what is on its sheet and what is chosen, the tool in hand, what the hand and the keyboard do with
// it, and each change's way to its .nvdraw file. The shapes themselves and the file are shared/drawing.ts.

import type { KeyboardEvent, PointerEvent as Press } from 'react';
import * as D from '../../../../../shared/drawing';
import type { Box, DrawColour, DrawElement } from '../../../../../shared/drawing';
import { errorMessage } from '../../../lib/errors';
import * as A from '../../../state/actions';
import { docs } from '../../../state/docs';
import { getWorkspace } from '../../../state/layout';
import { getState, showError, toast } from '../../../state/store';
import { arrowPan } from '../../../views/canvas/navigation';
import { svgToPngBytes } from '../../../views/canvas/whiteboard/export';
import { follow, isPalm, pan, placeRing } from '../canvas/hands';
import { isTyping } from '../canvas/keys';
import type { Point } from '../canvas/look';
import { Viewer } from '../canvas/view';

export type Tool = 'select' | 'hand' | 'write' | 'pen' | 'eraser' | 'arrow' | 'line' | 'rect' | 'ellipse';
const KEYS: Record<string, Tool> = { v: 'select', h: 'hand', t: 'write', p: 'pen', e: 'eraser', a: 'arrow', l: 'line', r: 'rect', o: 'ellipse' };
export const WIDTHS = [2, 4, 8] as const;
/** How big words are at each width. */
const WORDS: Record<number, number> = { 2: 16, 4: 22, 8: 32 };

export interface Words { id?: string; x: number; y: number; text: string; size: number; colour: DrawColour }
interface State {
  ready: boolean;
  /** Why the file couldn't be read; nothing is written over it. */
  problem: string | null;
  elements: DrawElement[];
  chosen: Set<string>;
  tool: Tool;
  colour: DrawColour;
  width: number;
  fill: boolean;
  /** What the pointer is drawing, the box it is choosing with, how far it has dragged, what it has rubbed out. */
  draft: DrawElement | null;
  box: Box | null;
  by: Point | null;
  going: Set<string>;
  words: Words | null;
  undo: boolean;
  redo: boolean;
}
export const boxOf = (els: DrawElement[]) => {
  const b = D.drawingBounds(els);
  return b && { x: b.x, y: b.y, width: b.w, height: b.h };
};

export class Sketch {
  state: State = { ready: false, problem: null, elements: [], chosen: new Set(), tool: 'pen', colour: 'ink', width: 4, fill: false, draft: null, box: null, by: null, going: new Set(), words: null, undo: false, redo: false };
  readonly view = new Viewer();
  gesture: { cancel(): void } | null = null;
  space = false;
  private history = new D.DrawHistory();
  private rest: Pick<D.Drawing, 'extra' | 'version'> = { version: 1 };
  private heard = new Set<() => void>();

  constructor(readonly path: string, private readonly tabId: string) {}

  subscribe = (fn: () => void) => {
    this.heard.add(fn);
    return () => void this.heard.delete(fn);
  };
  set(patch: Partial<State>) {
    this.state = { ...this.state, ...patch };
    this.heard.forEach((fn) => fn());
  }
  get canEdit() {
    return getState().canEdit && !this.state.problem;
  }
  get name() {
    return A.titleOf(this.path);
  }
  chosen = () => this.state.elements.filter((el) => this.state.chosen.has(el.id));
  focus = () => this.view.surface?.focus({ preventScroll: true });
  all = () => this.state.elements.map((el) => boxOf([el])!);
  fit = (eased = true) => this.view.fit(this.all(), eased);

  // ── The file ──

  open(): () => void {
    let alive = true;
    let held = false;
    let off = () => {};
    const read = (words: string, first: boolean) => {
      const { elements, skipped, extra, version } = D.parseDrawing(words);
      this.rest = { extra, version };
      this.set({ elements, problem: null, ready: true });
      if (!first) return;
      if (skipped) toast(skipped === 1 ? 'One thing in this drawing couldn’t be read, so it isn’t shown.' : `${skipped} things in this drawing couldn’t be read, so they aren’t shown.`);
      requestAnimationFrame(() => {
        if (!alive) return;
        if (elements.length) this.fit(false);
        else this.view.set({ x: 0, y: 0, k: 1 });
        if (!isTyping(document.activeElement)) this.focus();
      });
    };
    docs.acquire(this.path).then((text) => {
      if (!alive) return docs.release(this.path);
      held = true;
      off = docs.subscribe(this.path, (next, origin) => origin !== `drawing:${this.tabId}` && read(next, false));
      read(text, true);
    }).catch((e: unknown) => alive && this.set({ problem: errorMessage(e), ready: true }));
    return () => {
      this.keepWords();
      alive = false;
      this.gesture?.cancel();
      off();
      if (held) docs.release(this.path);
      // One put away with nothing on it and no name of its own goes to the bin, once its sheet is really closed.
      if (held && !this.state.elements.length && /^Untitled (drawing|canvas)( \d+)?\.nvdraw$/i.test(this.path.split('/').pop()!))
        setTimeout(() => getWorkspace().closed[0]?.path === this.path && void window.nv.files.trash(this.path).catch(() => {}), 300);
    };
  }
  private keep(elements: DrawElement[]) {
    this.set({ elements, undo: this.history.canUndo, redo: this.history.canRedo });
    docs.update(this.path, D.serializeDrawing({ elements, ...this.rest }), `drawing:${this.tabId}`);
  }
  change(elements: DrawElement[]) {
    if (!this.canEdit) return;
    this.history.push(this.state.elements);
    this.keep(elements);
  }
  undo = () => this.back(this.history.undo(this.state.elements));
  redo = () => this.back(this.history.redo(this.state.elements));
  private back(elements: DrawElement[] | null) {
    if (!elements) return;
    this.set({ chosen: new Set(), words: null });
    this.keep(elements);
  }

  // ── What can be done ──

  setTool(tool: Tool, focus = true) {
    this.keepWords();
    this.gesture?.cancel();
    this.set({ tool, ...(tool === 'select' ? {} : { chosen: new Set<string>() }) });
    if (focus) this.focus();
  }
  /** A colour, a width or a fill: for what is drawn next, and for what is chosen. */
  look(patch: { colour?: DrawColour; width?: number; fill?: boolean }) {
    const { chosen, elements } = this.state;
    this.set(patch);
    if (!chosen.size) return;
    this.change(elements.map((el) => {
      if (!chosen.has(el.id)) return el;
      const colour = patch.colour ?? el.colour;
      if (el.kind === 'text') return { ...el, colour, size: patch.width ? WORDS[patch.width] : el.size };
      const next = { ...el, colour, width: patch.width ?? el.width };
      return patch.fill !== undefined && (next.kind === 'rect' || next.kind === 'ellipse') ? { ...next, fill: patch.fill || undefined } : next;
    }));
  }
  remove = () => {
    if (!this.state.chosen.size) return;
    this.change(this.state.elements.filter((el) => !this.state.chosen.has(el.id)));
    this.set({ chosen: new Set() });
  };
  duplicate = () => {
    const ids = new Set(this.state.elements.map((el) => el.id));
    const made = this.chosen().map((el) => {
      const copy = { ...D.moveElement(el, 20, 20), id: D.newId(ids) };
      ids.add(copy.id);
      return copy;
    });
    if (!made.length) return;
    this.change([...this.state.elements, ...made]);
    this.set({ chosen: new Set(made.map((el) => el.id)) });
  };
  order(front: boolean) {
    const { chosen, elements } = this.state;
    const [on, off] = [this.chosen(), elements.filter((el) => !chosen.has(el.id))];
    this.change(front ? [...off, ...on] : [...on, ...off]);
  }

  // ── Words ──

  write(el?: DrawElement, at: Point = this.view.centre()) {
    const { colour, width } = this.state;
    if (!this.canEdit || (el && el.kind !== 'text')) return;
    this.set({ tool: 'select', chosen: new Set(), words: el ? { ...(el as D.TextElement) } : { x: at.x, y: at.y - WORDS[width] / 2, text: '', size: WORDS[width], colour } });
  }
  keepWords = () => {
    const { words, elements } = this.state;
    if (!words) return;
    this.set({ words: null });
    const text = words.text.trimEnd();
    const was = elements.find((el): el is D.TextElement => el.id === words.id && el.kind === 'text');
    if (!text.trim()) return was && this.change(elements.filter((el) => el !== was));
    if (was) return was.text !== text ? this.change(elements.map((el) => (el === was ? { ...was, text } : el))) : undefined;
    this.change([...elements, { ...words, kind: 'text', id: D.newId(new Set(elements.map((el) => el.id))), text }]);
  };

  // ── The hand ──

  press(e: Press<HTMLElement>, ring: HTMLElement | null) {
    const { tool, chosen, elements, colour, width, fill } = this.state;
    if ((e.target as Element).closest('textarea')) return;
    if (e.button === 1 || (e.button === 0 && (this.space || tool === 'hand'))) {
      e.preventDefault();
      this.focus();
      return pan(this, e);
    }
    if (e.button !== 0) return;
    this.keepWords();
    this.focus();
    const sheet = this.view.surface!;
    const from = this.view.toWorld(e.clientX, e.clientY);
    const near = 6 / this.view.at.k;
    const at = (ev: { clientX: number; clientY: number }) => this.view.toWorld(ev.clientX, ev.clientY);
    const hit = D.elementAt(elements, from.x, from.y, near);

    if (tool === 'select' || !this.canEdit) {
      const more = e.shiftKey || e.ctrlKey || e.metaKey;
      if (!hit && !more) return pan(this, e, () => this.set({ chosen: new Set() }));
      if (!hit)
        return follow(this, e, sheet, {
          move: (ev) => this.set({ box: D.boxFrom(from.x, from.y, at(ev).x, at(ev).y) }),
          end: (kept) => {
            const { box } = this.state;
            this.set({ box: null, ...(kept && box ? { chosen: new Set([...chosen, ...D.elementsInBox(elements, box).map((el) => el.id)]) } : {}) });
          },
        });
      const next = chosen.has(hit.id) ? (more ? new Set([...chosen].filter((id) => id !== hit.id)) : chosen) : new Set(more ? [...chosen, hit.id] : [hit.id]);
      this.set({ chosen: next });
      if (!this.canEdit || !next.has(hit.id)) return;
      return follow(this, e, sheet, {
        move: (ev) => (this.state.by || Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) >= 3) && this.set({ by: { x: at(ev).x - from.x, y: at(ev).y - from.y } }),
        end: (kept) => {
          const { by } = this.state;
          this.set({ by: null });
          if (kept && by) this.change(elements.map((el) => (next.has(el.id) ? D.moveElement(el, by.x, by.y) : el)));
        },
      });
    }

    if (tool === 'write') {
      e.preventDefault();
      return this.write(hit?.kind === 'text' ? hit : undefined, from);
    }
    if (isPalm(e)) return this.gesture ? undefined : pan(this, e);
    e.preventDefault();

    if (tool === 'eraser') {
      const going = new Set<string>();
      let last = from;
      const over = (p: Point) => {
        const steps = Math.max(1, Math.ceil(Math.hypot(p.x - last.x, p.y - last.y) / near));
        const was = going.size;
        for (const el of elements) for (let i = 1; i <= steps && !going.has(el.id); i++) if (D.hitTest(el, last.x + ((p.x - last.x) * i) / steps, last.y + ((p.y - last.y) * i) / steps, near)) going.add(el.id);
        last = p;
        if (going.size !== was) this.set({ going: new Set(going) });
      };
      over(from);
      return follow(this, e, sheet, {
        move: (ev) => (placeRing(this, ring, ev), over(at(ev))),
        end: (kept) => {
          this.set({ going: new Set() });
          if (kept && going.size) this.change(elements.filter((el) => !going.has(el.id)));
        },
      });
    }

    const force = (ev: { pointerType: string; pressure: number }) => (ev.pointerType === 'mouse' || !ev.pressure ? 0.5 : ev.pressure);
    const base = { id: D.newId(new Set(elements.map((el) => el.id))), colour, width };
    const shape = (p: Point, even: boolean): DrawElement => {
      if (tool === 'rect' || tool === 'ellipse') return { ...base, kind: tool, ...D.boxFrom(from.x, from.y, p.x, p.y, even), ...(fill ? { fill } : {}) };
      const [x2, y2] = even ? D.snapAngle(from.x, from.y, p.x, p.y) : [p.x, p.y];
      return { ...base, kind: tool === 'line' ? 'line' : 'arrow', x1: from.x, y1: from.y, x2, y2 };
    };
    let points: D.StrokeElement['points'] = [[from.x, from.y, force(e)]];
    if (tool === 'pen') this.set({ draft: { ...base, kind: 'stroke', points } });
    follow(this, e, sheet, {
      move: (ev) => {
        if (tool !== 'pen') return this.set({ draft: shape(at(ev), ev.shiftKey) });
        // Every point the pen gave since the last frame, so a quick line stays smooth.
        const all = ev.getCoalescedEvents?.() ?? [];
        for (const p of all.length ? all : [ev]) points = D.addPoint(points, at(p).x, at(p).y, force(p), 0.75 / this.view.at.k);
        this.set({ draft: { ...base, kind: 'stroke', points } });
      },
      end: (kept) => {
        const { draft } = this.state;
        this.set({ draft: null });
        const b = draft && D.elementBounds(draft);
        if (kept && b && (tool === 'pen' || Math.hypot(b.w, b.h) >= 3)) this.change([...elements, draft]);
      },
    });
  }

  // ── The keyboard ──

  /** The shape in hand, put down in the middle. */
  private stamp() {
    const { tool, colour, width, fill, elements } = this.state;
    const { x, y } = this.view.centre();
    const base = { id: D.newId(new Set(elements.map((el) => el.id))), colour, width };
    const el: DrawElement = tool === 'rect' || tool === 'ellipse' ? { ...base, kind: tool, x: x - 70, y: y - 45, w: 140, h: 90, ...(fill ? { fill } : {}) } : { ...base, kind: tool === 'line' ? 'line' : 'arrow', x1: x - 70, y1: y, x2: x + 70, y2: y };
    this.change([...elements, el]);
    this.set({ tool: 'select', chosen: new Set([el.id]) });
  }

  key(e: KeyboardEvent<HTMLElement>) {
    if (isTyping(e.target)) return;
    const { chosen, elements } = this.state;
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    const arrow = ({ arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] } as Record<string, number[]>)[key];
    const run = (() => {
      if (mod && key === 'z') return e.shiftKey ? this.redo : this.undo;
      if (mod && key === 'y') return this.redo;
      if (mod && key === 'a') return () => this.set({ tool: 'select', chosen: new Set(elements.map((el) => el.id)) });
      if (mod && key === 'd') return this.duplicate;
      if (key === '=' || key === '+') return () => this.view.zoom(1.25, undefined, undefined, true);
      if (key === '-' || key === '_') return () => this.view.zoom(0.8, undefined, undefined, true);
      if (e.shiftKey && e.code === 'Digit0') return () => this.view.zoomTo(1);
      if (e.shiftKey && e.code === 'Digit2') return () => chosen.size && this.view.fit([boxOf(this.chosen())!], true, 2);
      if (e.code === 'Digit0' || (e.shiftKey && e.code === 'Digit1')) return () => this.fit();
      if (key === 'escape') return () => (chosen.size ? this.set({ chosen: new Set() }) : this.setTool('select'));
      if (e.target !== this.view.surface) return undefined;
      if (key === 'delete' || key === 'backspace') return this.remove;
      if (key === 'enter') return () => {
        const [one] = this.chosen();
        if (one?.kind === 'text') this.write(one);
        else if (this.state.tool === 'write') this.write();
        else if (['rect', 'ellipse', 'line', 'arrow'].includes(this.state.tool)) this.stamp();
        else if (elements.length) this.set({ tool: 'select', chosen: new Set([elements.at(-1)!.id]) });
      };
      // Ctrl and an arrow goes from one thing to the next, in the order they were drawn.
      if (mod && arrow && elements.length) return () => {
        const i = elements.findIndex((el) => chosen.has(el.id));
        this.set({ tool: 'select', chosen: new Set([elements[(i + arrow[0] + arrow[1] + elements.length) % elements.length].id]) });
      };
      if (arrow && chosen.size) return () => {
        const step = (e.shiftKey ? 10 : 1) / this.view.at.k;
        this.change(elements.map((el) => (chosen.has(el.id) ? D.moveElement(el, arrow[0] * step, arrow[1] * step) : el)));
      };
      if (arrow) return () => {
        const p = arrowPan(e.key, e.shiftKey, this.view.size);
        if (p) this.view.pan(p.dx, p.dy, true);
      };
      if (key === ' ') return () => {
        this.space = true;
        this.view.surface!.dataset.space = '';
      };
      const to = !mod && !e.altKey && !e.shiftKey ? KEYS[key] : undefined;
      return to && (this.canEdit || to === 'select' || to === 'hand') ? () => this.setTool(to) : undefined;
    })();
    if (!run) return;
    e.preventDefault();
    e.stopPropagation();
    run();
  }
  letGo() {
    this.space = false;
    delete this.view.surface?.dataset.space;
  }

  // ── Out of it ──

  private picture(white: boolean) {
    const { elements } = this.state;
    const b = D.drawingBounds(elements)!;
    return { svg: D.drawingToSvg(elements, { look: 'light', background: white ? 'white' : null, title: this.name }), width: Math.ceil(b.w + 48), height: Math.ceil(b.h + 48) };
  }
  async saveAs(kind: 'svg' | 'png') {
    if (!this.state.elements.length) return void toast('Draw something first.');
    try {
      const p = this.picture(kind === 'png');
      const file = await window.nv.exports.drawing(this.name, kind, kind === 'svg' ? `<?xml version="1.0" encoding="UTF-8"?>\n${p.svg}\n` : await svgToPngBytes(p.svg, p.width, p.height));
      if (file) toast(`Saved ${this.name} as ${kind === 'svg' ? 'an SVG' : 'a picture'}.`, { label: 'Show', run: () => void window.nv.exports.reveal(file) });
    } catch (e) {
      showError(e);
    }
  }
  /** The handwriting read and kept as a note, with the drawing under it. */
  async toNote() {
    if (!this.state.elements.length) return void toast('Draw something first.');
    try {
      const p = this.picture(true);
      const png = new Blob([(await svgToPngBytes(p.svg, p.width, p.height)) as BlobPart], { type: 'image/png' });
      const url = await new Promise<string>((done) => {
        const r = new FileReader();
        r.onload = () => done(r.result as string);
        r.readAsDataURL(png);
      });
      const typed = this.state.elements.flatMap((el) => (el.kind === 'text' ? [el.text] : []));
      const read = await window.nv.ink.toMarkdown(this.path, 1, url);
      const words = read.source === 'summary' ? typed.join('\n\n') : read.markdown.replace(/^## Page 1 ink notes\s*/, '');
      if (!words) return void toast('No words could be read in this drawing.');
      await A.newNote(A.folderOf(this.path), 'beside', `${words}\n\n![[${this.path.split('/').pop()}]]\n`, this.name);
    } catch (e) {
      showError(e);
    }
  }
}
