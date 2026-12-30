// Every working number in the window: which one it is, and how it stands now. A drag changes only the letters inside these
// elements, never the note, so two hundred of them keep up with the pointer and Escape has nothing to undo.

import { readNumber, sayChange } from '../../../../shared/number-look';
import { sameRef, type Book, type Ref } from '../../../../shared/sums';
import { cellPlace } from '../../../../shared/table-edit';
import type { EditorView } from '@codemirror/view';
import { deskOf } from '../../editor/tableDesk';
import { inWhole, wholeOf } from '../../editor/within';
import { placeChanges } from './beside';
import { book, justNow, keyOf, onNumbers, sheetIn, sheetOf, show, tried, viewHolding } from './book';

/** Where numbers can be worked with. Anywhere else (an earlier version, an answer, a preview) they are only words. */
export const PLACES = '.cm-content, .reading-body, .x-sums-slip';
const bound = new WeakMap<HTMLElement, Ref>();
/** A number drawn on a slip says itself which one it is. */
export function bind(el: HTMLElement, ref: Ref): void {
  bound.set(el, ref);
  paintSoon();
}

/** The elements that are numbers, each with the one it is. */
export function numbersOn(root: ParentNode = document): [HTMLElement, Ref][] {
  const out: [HTMLElement, Ref][] = [];
  /** Drawn pages, by where they are drawn and the note they are of: told apart by their order. */
  const pages = new Map<Element, Map<string, HTMLElement[]>>();
  for (const el of root.querySelectorAll<HTMLElement>('.x-sums-n')) {
    const own = bound.get(el);
    if (own) out.push([el, own]);
    else if (el.dataset.i !== undefined) out.push([el, { path: el.dataset.from!, i: Number(el.dataset.i) }]);
    else {
      const page = el.closest('.nv-embed-note, .cm-nv-table, .fp-box .cm-editor, .reading-body');
      const path = el.dataset.from;
      if (!page || !path || !el.closest(PLACES)) continue;
      show(path);
      const table = page.matches('.cm-nv-table');
      const at = table ? inCell(el, path) : page.matches('.cm-editor') ? inBox(el, path) : null;
      if (at) out.push([el, at]);
      if (table || page.matches('.cm-editor')) continue;
      const by = pages.get(page) ?? new Map<string, HTMLElement[]>();
      by.set(path, [...(by.get(path) ?? []), el]);
      pages.set(page, by);
    }
  }
  for (const [page, by] of pages) for (const [path, els] of by) out.push(...inOrder(els, path, page.matches('.reading-body')));
  return out;
}

/** Which one an element is, while the words it was found in haven't changed. */
const found = new WeakMap<HTMLElement, { words: object; ref: Ref | null }>();
const known = (el: HTMLElement, words: object, look: () => Ref | null): Ref | null => {
  const had = found.get(el);
  if (had?.words === words) return had.ref;
  const ref = look();
  found.set(el, { words, ref });
  return ref;
};

/** In a table being written: by its cell. */
function inCell(el: HTMLElement, path: string): Ref | null {
  const view = viewHolding(el);
  if (!view) return null;
  return known(el, wholeOf(view).state.doc, () => {
    const td = el.closest<HTMLElement>('[data-row][data-col]');
    const place = deskOf(el)?.place();
    const cell = td && place && cellPlace(view.state.sliceDoc(place.from, place.to), Number(td.dataset.row), Number(td.dataset.col));
    if (!cell) return null;
    const nth = [...td.querySelectorAll<HTMLElement>('.x-sums-n')].filter((x) => x.dataset.note === el.dataset.note).indexOf(el);
    const [from, to] = [place.from + cell.from, place.from + cell.to];
    const i = sheetIn(view.state.doc).marks.flatMap((m, n) => (m.from >= from && m.end <= to && m.note === el.dataset.note ? [n] : []))[nth];
    return i === undefined ? null : { path, i: before(view) + i };
  });
}
/** How many of the note's numbers stand before the first of these words. */
const before = (view: EditorView): number => {
  const from = inWhole(view, 0);
  return from ? sheetIn(wholeOf(view).state.doc).marks.filter((m) => m.from < from).length : 0;
};
/** On a free page: by where it stands in its box. */
function inBox(el: HTMLElement, path: string): Ref | null {
  const view = viewHolding(el);
  if (!view) return null;
  return known(el, wholeOf(view).state.doc, () => {
    const at = view.posAtDOM(el);
    const i = sheetIn(view.state.doc).marks.findIndex((m) => m.from === at);
    return i < 0 ? null : { path, i: before(view) + i };
  });
}

function inOrder(els: readonly HTMLElement[], path: string, lines: boolean): [HTMLElement, Ref][] {
  const sheet = sheetOf(path);
  if (!sheet) return [];
  const { marks } = sheet;
  if (!els.every((el) => found.get(el)?.words === sheet)) {
    const left = new Map<string, number[]>();
    marks.forEach((m, i) => left.set(m.note, [...(left.get(m.note) ?? []), i]));
    for (const el of els) {
      const these = left.get(el.dataset.note ?? '') ?? [];
      const line = Number(el.closest<HTMLElement>('[data-line]')?.dataset.line ?? NaN);
      const at = lines ? these.findIndex((i) => marks[i].line === line) : 0;
      const [i] = these.splice(Math.max(0, at), 1);
      found.set(el, { words: sheet, ref: i === undefined ? null : { path, i } });
    }
  }
  return els.flatMap((el): [HTMLElement, Ref][] => {
    const ref = found.get(el)!.ref;
    return ref ? [[el, ref]] : [];
  });
}
export const refOf = (el: HTMLElement): Ref | null => bound.get(el) ?? numbersOn(el.closest(PLACES) ?? document).find(([x]) => x === el)?.[1] ?? null;

// ── How each stands ──

let chosen: Ref | null = null;
export const chosenNow = (): Ref | null => chosen;
export function choose(ref: Ref | null): void {
  chosen = ref;
  paintSoon();
}

/** Whether what is done to a number here is written, or only tried: a page being read, or one that can't be changed. */
export const writesAt = (el: Element): boolean => {
  const slip = el.closest<HTMLElement>('.x-sums-slip');
  if (slip) return slip.dataset.writes === 'true';
  return viewHolding(el)?.state.readOnly === false;
};

const put = (el: HTMLElement, name: string, value: string | null) => {
  if (value === null) {
    if (el.hasAttribute(name)) el.removeAttribute(name);
  } else if (el.getAttribute(name) !== value) el.setAttribute(name, value);
};

function dress(el: HTMLElement, ref: Ref, b: Book, moved: ReadonlySet<string>): void {
  const m = b.mark(ref);
  if (!m) return;
  const key = keyOf(ref);
  const live = moved.has(key);
  const isSum = m.sum !== undefined;
  const a = isSum || live || m.name ? b.answer(ref) : null;
  const text = live && a ? a.text : m.written;
  if (el.textContent !== text) el.textContent = text;
  const own = tried().some((s) => sameRef(s.ref, ref));
  // Between the two as they are written, so what it says is what can be seen.
  const by = live && !own ? (readNumber(text)?.a.v ?? m.a.v) - m.a.v : justNow(key);
  put(el, 'data-kind', isSum ? 'answer' : 'number');
  put(el, 'data-by', by ? sayChange(0, by, m.dress) || null : null);
  if (!by) put(el, 'data-at', null);
  put(el, 'data-tried', live && !writesAt(el) ? '' : null);
  put(el, 'data-chosen', sameRef(chosen, ref) ? '' : null);
  put(el, 'data-wrong', a?.trouble ?? null);
  const old = !live && isSum && a && !a.trouble && a.text !== m.written ? a.text : null;
  put(el, 'data-old', old);
  const name = m.name ?? (isSum ? 'Answer' : 'Number');
  const how = isSum ? `= ${m.sum}` : m.min !== undefined ? `from ${m.min} to ${m.max}` : '';
  put(el, 'role', 'spinbutton');
  put(el, 'tabindex', '0');
  put(el, 'aria-label', name);
  put(el, 'aria-valuenow', String(a?.value ?? m.a.v));
  put(el, 'aria-valuetext', `${text}${isSum ? `, worked out: ${m.sum}` : ''}${a?.trouble ? `. ${a.trouble}` : ''}`);
  put(el, 'aria-valuemin', m.min === undefined ? null : String(m.min));
  put(el, 'aria-valuemax', m.max === undefined ? null : String(m.max));
  const does = a?.trouble ?? (old ? `Would now be ${old}. Press to see why` : isSum ? 'Press to see what it stands on, or pull on it to work backwards' : writesAt(el) ? 'Drag it sideways, or press Enter to type' : 'Drag it to see what happens. Nothing is written until you keep it');
  put(el, 'title', el.closest('.x-sums-slip') ? null : `${name}${how ? `  ${how}` : ''}\n${does}`);
}

let queued = 0;
export function paint(): void {
  cancelAnimationFrame(queued);
  queued = 0;
  const b = book();
  const set = tried().map((s) => s.ref);
  const moved = new Set([...set, ...(set.length ? b.reached(set) : [])].map(keyOf));
  const all = numbersOn();
  for (const [el, ref] of all) dress(el, ref, b, moved);
  // One trouble is said once, at the first number it stops.
  const said = new Set<string>();
  for (const [el] of all) {
    const wrong = el.closest('.x-sums-slip') ? undefined : el.dataset.wrong;
    put(el, 'data-says', wrong && !said.has(wrong) ? wrong : null);
    if (wrong) said.add(wrong);
  }
  if (placeChanges(all.flatMap(([el]) => (el.dataset.by ? [el] : [])))) paintSoon();
}
export function paintSoon(): void {
  queued ||= requestAnimationFrame(paint);
}
onNumbers(paintSoon);
