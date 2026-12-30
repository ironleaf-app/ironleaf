// The hand on a working number: pressed, it is chosen; pulled sideways it changes, and so does everything that stands on
// it; pressed twice or Enter, it is typed. One set of listeners for the whole window, so a number in a table, a sheet being
// read and a slip all behave the same. Loaded the first time a note with working numbers is shown.

import { redo, undo } from '@codemirror/commands';
import { stepBack } from '../../editor/within';
import { stepFor, toStep } from '../../../../shared/number-look';
import { sameRef, type Ref } from '../../../../shared/sums';
import { openMenu } from '../../components/Menu';
import { book, tried, tryOut, viewHolding, withSetting, write, type Setting } from './book';
import { chosenNow, choose, numbersOn, PLACES, paintSoon, refOf, writesAt } from './paint';
import { closeSlip, numberMenu, openLadder, openMakeIt, openType, slipOver } from './slips';

/** Pixels to a step. */
const APART = 4;
const START = 4;

const numberUnder = (e: Event): HTMLElement | null => {
  const el = (e.target as Element | null)?.closest?.<HTMLElement>('.x-sums-n') ?? null;
  return el?.hasAttribute('tabindex') && el.closest(PLACES) ? el : null;
};

interface Reach {
  from: number;
  step: number;
  min: number;
  max: number;
}
/** How a number moves: in steps of its own size, between its least and most. One that began above 0 stops at 0. */
function reachOf(ref: Ref): Reach {
  const b = book();
  const m = b.mark(ref)!;
  const own = tried().find((s) => sameRef(s.ref, ref));
  const from = own?.value ?? b.answer(ref).value;
  const range = m.min !== undefined && m.max !== undefined ? { min: m.min, max: m.max } : undefined;
  return { from, step: stepFor(m.a.v, m.dress, range), min: range?.min ?? (m.a.v >= 0 && m.sum === undefined ? 0 : -Infinity), max: range?.max ?? Infinity };
}
function moveBy(value: number, by: number, r: Reach, held: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }, least: number): number {
  const step = held.shiftKey ? Math.max(least, r.step / 10) : held.ctrlKey || held.metaKey ? r.step * 10 : r.step;
  return Math.min(r.max, Math.max(r.min, toStep(value + by * step, step)));
}
const leastOf = (ref: Ref): number => {
  const { a, dress } = book().mark(ref)!;
  return stepFor(0, { ...dress, places: Math.max(dress.places, a.money && a.v < 100 ? 2 : 0) });
};

/** What letting go does: a number is written (or kept in mind, on a page being read), an answer asks which number gives way. */
function letGo(el: HTMLElement, ref: Ref, value: number, before: readonly Setting[]): void {
  const m = book().mark(ref);
  if (!m) return tryOut([]);
  if (m.sum !== undefined) return openMakeIt(el, ref, value, before);
  if (value === m.a.v && !tried().some((s) => !sameRef(s.ref, ref))) return tryOut([]);
  const set: Setting = { ref, value };
  if (writesAt(el)) void write([set], ref.path);
  else tryOut(withSetting(set));
}

let drag: { el: HTMLElement; ref: Ref; x: number; last: { x: number; y: number }; reach: Reach; least: number; value: number; moved: boolean; before: readonly Setting[] } | null = null;
let nudged = 0;

function down(e: PointerEvent): void {
  const el = numberUnder(e);
  if (!el || e.button !== 0) return;
  const ref = refOf(el);
  if (!ref || !book().mark(ref)) return;
  e.preventDefault();
  e.stopPropagation();
  settle();
  drag = { el, ref, x: e.clientX, last: { x: e.clientX, y: e.clientY }, reach: reachOf(ref), least: leastOf(ref), value: 0, moved: false, before: tried() };
  drag.value = drag.reach.from;
  choose(ref);
  el.focus({ preventScroll: true });
}
function move(e: PointerEvent): void {
  // The window says the pointer moved when only the page under it did.
  if (!drag || (e.clientX === drag.last.x && e.clientY === drag.last.y)) return;
  if (!e.buttons) return up(e);
  drag.last = { x: e.clientX, y: e.clientY };
  const by = e.clientX - drag.x;
  if (!drag.moved && Math.abs(by) < START) return;
  if (!drag.moved) {
    drag.moved = true;
    drag.x = e.clientX;
    document.documentElement.dataset.sumsDrag = '';
    if (!drag.el.closest('.x-sums-slip')) closeSlip();
    return;
  }
  const steps = Math.trunc(by / APART);
  if (!steps) return;
  drag.x += steps * APART;
  drag.value = moveBy(drag.value, steps, drag.reach, e, drag.least);
  tryOut(withSetting({ ref: drag.ref, value: drag.value }));
}
function up(e: PointerEvent): void {
  if (!drag) return;
  const { el, ref, value, moved, before } = drag;
  drag = null;
  delete document.documentElement.dataset.sumsDrag;
  if (moved) letGo(el, ref, value, before);
  else if (e.type === 'pointerup' && book().mark(ref)?.sum !== undefined) openLadder(el, ref);
}
function putBack(): void {
  const before = drag?.before ?? [];
  drag = null;
  window.clearTimeout(nudged);
  nudged = 0;
  delete document.documentElement.dataset.sumsDrag;
  tryOut(before);
}

/** Steps taken with the keys are one change: written when they stop. */
let stepped: { el: HTMLElement; ref: Ref; value: number; before: readonly Setting[] } | null = null;
function settle(): void {
  window.clearTimeout(nudged);
  const s = stepped;
  stepped = null;
  if (s) letGo(s.el, s.ref, s.value, s.before);
}
function step(el: HTMLElement, ref: Ref, by: 1 | -1, e: KeyboardEvent): void {
  const reach = reachOf(ref);
  const value = moveBy(stepped && sameRef(stepped.ref, ref) ? stepped.value : reach.from, by, reach, e, leastOf(ref));
  stepped = { el, ref, value, before: stepped?.before ?? tried() };
  tryOut(withSetting({ ref, value }));
  window.clearTimeout(nudged);
  nudged = window.setTimeout(settle, 650);
}

function key(e: KeyboardEvent): void {
  if (e.key === 'Escape' && drag) return stop(e, putBack);
  const el = numberUnder(e);
  if (!el || document.activeElement !== el) return;
  const ref = refOf(el);
  const m = ref && book().mark(ref);
  if (!ref || !m) return;
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') return stop(e, () => step(el, ref, e.key === 'ArrowUp' ? 1 : -1, e));
  if (e.key === 'Escape') {
    if (stepped) return stop(e, () => (tryOut(stepped!.before), (stepped = null), window.clearTimeout(nudged)));
    if (slipOver()) return;
    return stop(e, () => leave(el, ref, 1));
  }
  // Undo and Redo are the note's, though the keys are on the number.
  const view = viewHolding(el);
  if ((e.ctrlKey || e.metaKey) && view && /^[zy]$/i.test(e.key)) return stop(e, () => (settle(), stepBack(view, e.key.toLowerCase() === 'y' || e.shiftKey ? redo : undo)));
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'Enter' || e.key === 'F2') return stop(e, () => (settle(), openType(el, ref)));
  if (/^[\d.$£€-]$/.test(e.key)) return stop(e, () => (settle(), openType(el, ref, e.key)));
  if (e.key === ' ') return stop(e, () => (settle(), openLadder(el, ref)));
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') return stop(e, () => (settle(), leave(el, ref, e.key === 'ArrowLeft' ? -1 : 1)));
  if (e.key === 'Tab' && !el.closest('.x-sums-slip')) {
    const all = numbersOn(el.closest('.cm-content, .reading-body') ?? document).map(([x]) => x);
    const next = all[all.indexOf(el) + (e.shiftKey ? -1 : 1)];
    if (next) return stop(e, () => (settle(), next.focus()));
    if (view) return stop(e, () => leave(el, ref, 1));
  }
}
const stop = (e: Event, then: () => void) => {
  e.preventDefault();
  e.stopPropagation();
  then();
};
/** Back to the words, just before or after the number. */
function leave(el: HTMLElement, ref: Ref, side: 1 | -1): void {
  choose(null);
  const view = viewHolding(el);
  if (!view || el.closest('.x-sums-slip')) return el.blur();
  const at = view.posAtDOM(el);
  view.dispatch({ selection: { anchor: side < 0 || el.closest('.cm-nv-table') ? at : (book().mark(ref) ? endOf(view.state.doc.toString(), at) : at) } });
  view.focus();
}
const endOf = (text: string, at: number) => {
  const end = text.indexOf('-->', at);
  return end < 0 ? at : end + 3;
};

/** The number typed, or pressed twice. */
function twice(e: MouseEvent): void {
  const el = numberUnder(e);
  const ref = el && refOf(el);
  if (!el || !ref) return;
  stop(e, () => openType(el, ref));
}
function menu(e: MouseEvent): void {
  const el = numberUnder(e);
  const ref = el && refOf(el);
  if (!el || !ref) return;
  stop(e, () => {
    choose(ref);
    openMenu(e.clientX || e.clientY ? e : el, numberMenu(el, ref));
  });
}
const swallow = (e: Event) => {
  if (!numberUnder(e)) return;
  e.stopPropagation();
  if (e.type === 'mousedown') e.preventDefault();
};

let on = false;
/** The window's listeners, put on once. */
export function hands(): void {
  if (on) return paintSoon();
  on = true;
  document.addEventListener('pointerdown', down, true);
  document.addEventListener('pointermove', move, true);
  document.addEventListener('pointerup', up, true);
  document.addEventListener('pointercancel', putBack, true);
  document.addEventListener('keydown', key, true);
  document.addEventListener('dblclick', twice, true);
  document.addEventListener('contextmenu', menu, true);
  // A press on a number is not a press on the words under it.
  for (const kind of ['mousedown', 'mouseup', 'click'] as const) document.addEventListener(kind, swallow, true);
  document.addEventListener('focusin', (e) => {
    const el = numberUnder(e);
    const ref = el && refOf(el);
    if (ref) choose(ref);
  });
  document.addEventListener('focusout', (e) => {
    if (!numberUnder(e)) return;
    if (stepped) settle();
    // A slip opened from it keeps it lit.
    if (chosenNow() && !slipOver()) choose(null);
  });
  paintSoon();
}
