// SPDX-License-Identifier: AGPL-3.0-or-later
// A picture in a note, worked on by hand (9.0): press it and it takes round handles at its corners and a small bar above.
// Drag a corner to size it; the bar puts it left, in the middle, right or beside the words, writes a caption, crops it or
// lets you draw on it. Two or three on one line stand side by side at one height. What is chosen is written after the
// picture's name (src/shared/picture.ts); cropping and drawing make a new file and leave the first as it was.

import { Annotation, EditorSelection, EditorState, Prec, StateEffect, StateField, type Extension } from '@codemirror/state';
import { Decoration, EditorView, keymap, WidgetType, type DecorationSet } from '@codemirror/view';
import { BESIDE_WIDTH, isBeside, madeFrom, onlyPictures, picturesIn, pictureText, type PictureAt, type PictureLook, type Place } from '../../../shared/picture';
import { isRemoteFileSource } from '../../../shared/remote-file';
import { iconMarkup, type IconName } from '../components/Icon';
import { openMenu, type MenuItem } from '../components/Menu';
import { fileUrl, isImage, resolveFile } from '../lib/resolve';
import { settled } from './quiet';
import { within } from './within';

export interface PictureHost {
  open(target: string): void;
  /** Crop it or draw on it: gives back the link to the new picture. */
  change(file: string, how: 'crop' | 'draw'): Promise<string | null>;
  reveal(file: string): void;
}
const hosts = new WeakMap<EditorView, PictureHost>();

const decoded = (s: string): string => {
  try {
    return decodeURI(s);
  } catch {
    return s;
  }
};
/** The picture's file in the vault, or its address. */
export const pictureFile = (target: string, from: string): string | null => (/^[a-z][a-z0-9+.-]*:/i.test(target) ? null : resolveFile(decoded(target), from));
const isPicture = (path: string) => (target: string): boolean => {
  if (isRemoteFileSource(target)) return false;
  if (/^(?:https?|data|nv-file):/i.test(target)) return true;
  const file = pictureFile(target, path);
  return file ? isImage(file) : isImage(target);
};

// ── Which picture is chosen ──

const choosePicture = StateEffect.define<number | null>();
export const pictureChosen = StateField.define<number | null>({
  create: () => null,
  update(value, tr) {
    for (const e of tr.effects) if (e.is(choosePicture)) return e.value;
    if (value === null) return null;
    if (tr.docChanged) value = tr.changes.mapPos(value, 1);
    return tr.selection && tr.newSelection.main.head !== value ? null : value;
  },
});
const looseClick = Annotation.define<boolean>();

/** A line of nothing but pictures, drawn as one: a block of its own. */
export function pictureLine(state: EditorState, line: { from: number; to: number; text: string }, path: string): Decoration | null {
  if (!line.text.includes('![')) return null;
  const all = onlyPictures(line.text, isPicture(path));
  // One beside words that aren't there yet keeps its line, for the words to go on.
  if (!all || (all.length === 1 && isBeside(all[0].look.place))) return null;
  return Decoration.replace({ block: true, widget: new PicturesWidget(all, line.text, chosenIn(state, line.from, all, true), true, path) });
}
/** A picture among words. */
export function pictureInline(state: EditorState, from: number, to: number, path: string): PicturesWidget | null {
  const text = state.sliceDoc(from, to);
  const [p] = picturesIn(text);
  if (!p || p.from || p.to !== text.length || !isPicture(path)(p.target)) return null;
  return new PicturesWidget([p], text, chosenIn(state, from, [p], false), false, path);
}
function chosenIn(state: EditorState, from: number, all: PictureAt[], block: boolean): number {
  const at = state.field(pictureChosen, false) ?? null;
  const own = at === null ? -1 : all.findIndex((p) => from + p.from === at);
  if (own >= 0 || !block) return own;
  const { main, ranges } = state.selection;
  if (ranges.length > 1 || !main.empty || !state.field(isWorking, false)) return -1;
  const end = from + all.at(-1)!.to;
  if (main.head < from || main.head > Math.max(end, state.doc.lineAt(from).to)) return -1;
  const near = all.findIndex((p) => main.head <= from + p.to);
  return near < 0 ? all.length - 1 : near;
}
/** Whether the person is in this note, not only looking at it. */
const working = StateEffect.define<boolean>();
const isWorking = StateField.define<boolean>({
  create: () => false,
  update: (value, tr) => {
    for (const e of tr.effects) if (e.is(working)) value = e.value;
    return value;
  },
});

/** The line a picture stands beside words on. */
export function besideLine(text: string, path: string): { place: Place; width: number } | null {
  if (!text.includes('|beside-')) return null;
  const p = picturesIn(text).find((x) => isBeside(x.look.place) && isPicture(path)(x.target));
  return p ? { place: p.look.place!, width: p.look.width ?? BESIDE_WIDTH } : null;
}

const node = (tag: string, cls: string): HTMLElement => {
  const el = document.createElement(tag);
  el.className = cls;
  return el;
};

export class PicturesWidget extends WidgetType {
  constructor(readonly all: PictureAt[], readonly text: string, readonly chosen: number, readonly block: boolean, readonly path: string) {
    super();
  }
  eq(other: PicturesWidget) {
    return other.text === this.text && other.chosen === this.chosen && other.block === this.block && other.path === this.path;
  }
  get estimatedHeight() {
    return this.block ? 260 : -1;
  }
  /** The words after it stand beside it. */
  get beside(): boolean {
    return !this.block && isBeside(this.all[0].look.place);
  }
  get src(): string[] {
    return this.all.map((p) => {
      const file = pictureFile(p.target, this.path);
      return file ? fileUrl(file) : p.target;
    });
  }
  toDOM(view: EditorView) {
    const box = node(this.block ? 'div' : 'span', 'cm-nv-pics');
    if (this.block) box.dataset.block = '';
    if (this.all.length > 1) box.dataset.row = '';
    this.src.forEach((src, i) => {
      const pic = node('span', 'nv-pic');
      const img = document.createElement('img');
      img.className = 'cm-nv-image';
      img.draggable = false;
      img.onload = () => {
        pic.style.setProperty('--ratio', String(img.naturalWidth / Math.max(1, img.naturalHeight)));
        view.requestMeasure();
      };
      img.onerror = () => (img.classList.add('is-broken'), view.requestMeasure());
      img.src = src;
      const frame = node('span', 'nv-pic-frame');
      frame.append(img);
      pic.append(frame);
      box.append(pic);
      img.addEventListener('mousedown', (e) => {
        if (e.button === 1) return;
        e.preventDefault();
        pick(view, box, i);
        if (e.button === 0 && e.detail === 2) hosts.get(view)?.open(widgetOf.get(box)!.all[i].target);
      });
      img.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        openMenu(e, itemsFor(view, box, i));
      });
    });
    this.dress(box, view);
    return box;
  }
  updateDOM(dom: HTMLElement, view: EditorView) {
    const was = widgetOf.get(dom);
    if (!was || was.block !== this.block || was.path !== this.path || was.src.join('\n') !== this.src.join('\n')) return false;
    this.dress(dom, view);
    return true;
  }
  /** Everything about it but the picture itself. */
  private dress(box: HTMLElement, view: EditorView): void {
    widgetOf.set(box, this);
    [...box.children].forEach((el, i) => {
      const pic = el as HTMLElement;
      const { look, target } = this.all[i];
      const img = pic.querySelector('img')!;
      img.alt = look.words || target.split('/').pop()!.replace(/\.[a-z0-9]+$/i, '');
      pic.dataset.place = look.place ?? '';
      pic.style.width = look.width && this.all.length === 1 && !isBeside(look.place) ? `${look.width}px` : '';
      img.style.height = look.height && this.all.length === 1 ? `${look.height}px` : '';
      const on = this.chosen === i && !view.state.readOnly;
      pic.toggleAttribute('data-chosen', on);
      const frame = pic.querySelector('.nv-pic-frame')!;
      let say = pic.querySelector<HTMLInputElement | HTMLElement>('.nv-pic-say');
      const typing = say instanceof HTMLTextAreaElement && document.activeElement === say;
      if (!look.caption && !typing) say?.remove();
      else if (look.caption && !typing) {
        if (say instanceof HTMLTextAreaElement) (say.remove(), (say = null));
        if (!say) {
          say = node('span', 'nv-pic-say');
          say.addEventListener('mousedown', (e) => (e.preventDefault(), writeCaption(view, box, i)));
          pic.append(say);
        }
        say.textContent = look.words;
      }
      frame.querySelectorAll('.nv-pic-hand').forEach((h) => !on && h.remove());
      pic.querySelector('.nv-pic-bar')?.remove();
      if (!on) return;
      if (this.all.length === 1 && !frame.querySelector('.nv-pic-hand'))
        for (const corner of ['nw', 'ne', 'sw', 'se', 'w', 'e']) {
          const hand = node('i', 'nv-pic-hand');
          hand.dataset.at = corner;
          hand.addEventListener('pointerdown', (e) => size(view, box, e, corner));
          hand.addEventListener('mousedown', (e) => (e.preventDefault(), e.stopPropagation()));
          frame.append(hand);
        }
      const tools = bar(view, box, i);
      pic.append(tools);
      if (frame.clientHeight > 150 && frame.clientWidth > tools.offsetWidth + 40) tools.dataset.in = '';
    });
  }
  ignoreEvent() {
    return true;
  }
}
const widgetOf = new WeakMap<Element, PicturesWidget>();

const placeOf = (view: EditorView, box: HTMLElement, i: number): { from: number; to: number } | null => {
  const w = widgetOf.get(box);
  if (!w || !box.isConnected) return null;
  const at = view.posAtDOM(box);
  return view.state.sliceDoc(at, at + w.text.length) === w.text ? { from: at + w.all[i].from, to: at + w.all[i].to } : null;
};
function pick(view: EditorView, box: HTMLElement, i: number): void {
  const at = placeOf(view, box, i);
  if (!at) return;
  view.dispatch({ selection: EditorSelection.cursor(at.from), effects: [choosePicture.of(at.from), working.of(true)], annotations: [settled.of(true), looseClick.of(true)] });
  view.focus();
}
/** The picture written again, still chosen. */
function write(view: EditorView, box: HTMLElement, i: number, change: Partial<PictureLook>, target?: string): void {
  const at = placeOf(view, box, i);
  const w = widgetOf.get(box);
  if (!at || !w || view.state.readOnly) return;
  const p = w.all[i];
  const insert = target ? target.replace(/^!?\[\[([^\]|]+)(?:\|[^\]]*)?\]\]$|^!\[[^\]]*\]\((.+)\)$/, (_all, wiki, md) => pictureText({ wiki: !!wiki, target: (wiki ?? md).replace(/^<|>$/g, ''), look: { ...p.look, ...change } })) : pictureText({ ...p, look: { ...p.look, ...change } });
  view.dispatch({ changes: { from: at.from, to: at.to, insert }, selection: EditorSelection.cursor(at.from), effects: choosePicture.of(at.from), userEvent: 'input.picture', annotations: settled.of(true) });
}

/** Left, middle, right, or beside the words after it: then it goes to the start of those words, and comes back out again. */
function put(view: EditorView, box: HTMLElement, i: number, place: Place | null): void {
  const at = placeOf(view, box, i);
  const w = widgetOf.get(box);
  if (!at || !w || view.state.readOnly) return;
  const { state } = view;
  const { doc } = state;
  const p = w.all[i];
  const line = doc.lineAt(at.from);
  const next = pictureText({ ...p, look: { ...p.look, place, width: isBeside(place) ? Math.min(p.look.width ?? BESIDE_WIDTH, 420) : p.look.width } });
  const done = (changes: { from: number; to: number; insert: string } | { from: number; to: number; insert: string }[], caret: number) =>
    view.dispatch({ changes, selection: EditorSelection.cursor(caret), effects: choosePicture.of(caret), userEvent: 'input.picture', annotations: settled.of(true), scrollIntoView: true });
  if (isBeside(place) && !isBeside(p.look.place) && w.block && w.all.length === 1) {
    // The next words, past an empty line; words of their own kind (a heading, a list, a table) stay where they are.
    let n = line.number + 1;
    while (n <= doc.lines && !doc.line(n).text.trim() && n < line.number + 3) n++;
    const words = n <= doc.lines ? doc.line(n) : null;
    if (words?.text.trim() && !/^\s*(?:#{1,6}\s|[-*+]\s|\d+[.)]\s|>|\||```|~~~|!\[|<(?:div|!--)|\[TOC\])/i.test(words.text)) return done({ from: line.from, to: words.from, insert: `${next} ` }, line.from);
    return done({ from: at.from, to: at.to, insert: `${next} ` }, at.from);
  }
  if (!isBeside(place) && isBeside(p.look.place) && line.text.slice(at.to - line.from).trim() && !line.text.slice(0, at.from - line.from).trim())
    return done({ from: line.from, to: at.to + (/^ /.test(doc.sliceString(at.to, at.to + 1)) ? 1 : 0), insert: `${next}\n\n` }, line.from);
  done({ from: at.from, to: at.to, insert: next }, at.from);
}
function remove(view: EditorView, box: HTMLElement, i: number): void {
  const at = placeOf(view, box, i);
  if (at) drop(view, at.from, at.to);
}
function drop(view: EditorView, from: number, to: number): void {
  const line = view.state.doc.lineAt(from);
  const alone = !(line.text.slice(0, from - line.from) + line.text.slice(to - line.from)).trim();
  const gap = !alone && /^ /.test(line.text.slice(to - line.from)) ? 1 : 0;
  const start = alone ? line.from : from;
  view.dispatch({ changes: { from: start, to: alone ? line.to : to + gap }, selection: EditorSelection.cursor(start), effects: choosePicture.of(null), userEvent: 'delete', annotations: settled.of(true) });
  view.focus();
}

/** Dragged by a corner or a side: it keeps its shape, and the page it is on is as wide as it gets. */
function size(view: EditorView, box: HTMLElement, e: PointerEvent, corner: string): void {
  if (e.button !== 0) return;
  e.preventDefault();
  e.stopPropagation();
  const hand = e.currentTarget as HTMLElement;
  const pic = hand.closest<HTMLElement>('.nv-pic')!;
  const img = pic.querySelector('img')!;
  const start = img.getBoundingClientRect();
  const { place } = widgetOf.get(box)!.all[0].look;
  const page = pic.closest('.n-page')?.clientWidth ?? view.scrollDOM.clientWidth;
  const most = isBeside(place) ? Math.round(page * 0.36) : (view.contentDOM.querySelector('.cm-line:not(.cm-nv-beside)')?.clientWidth ?? view.contentDOM.clientWidth);
  const way = (corner.includes('w') ? -1 : 1) * (place === 'center' ? 2 : 1);
  const zoom = start.width / Math.max(1, img.offsetWidth);
  let width = 0;
  hand.setPointerCapture(e.pointerId);
  pic.dataset.sizing = '';
  const move = (m: PointerEvent) => {
    width = Math.round(Math.min(most, Math.max(48, (start.width + (m.clientX - e.clientX) * way) / zoom)));
    if (!isBeside(place)) pic.style.width = `${width}px`;
    img.style.height = '';
    pic.dataset.sizing = `${width} wide`;
    if (isBeside(place)) pic.closest<HTMLElement>('.cm-nv-beside')?.style.setProperty('--pic', `${width}px`);
  };
  const up = () => {
    hand.removeEventListener('pointermove', move);
    hand.removeEventListener('pointerup', up);
    hand.removeEventListener('pointercancel', up);
    delete pic.dataset.sizing;
    if (width) write(view, box, 0, { width, height: null });
  };
  hand.addEventListener('pointermove', move);
  hand.addEventListener('pointerup', up);
  hand.addEventListener('pointercancel', up);
}

/** The words under it, typed where they stand. */
function writeCaption(view: EditorView, box: HTMLElement, i: number): void {
  if (view.state.readOnly) return;
  const pic = box.children[i] as HTMLElement;
  const { look } = widgetOf.get(box)!.all[i];
  pic.querySelector('.nv-pic-say')?.remove();
  const say = document.createElement('textarea');
  say.className = 'nv-pic-say';
  say.rows = 1;
  say.value = look.words;
  say.placeholder = 'What the picture shows';
  say.setAttribute('aria-label', 'Caption');
  const grow = () => {
    say.style.height = 'auto';
    say.style.height = `${say.scrollHeight}px`;
    view.requestMeasure();
  };
  let left = false;
  const keep = (go: boolean) => {
    if (left) return;
    left = true;
    const words = say.value.replace(/\s+/g, ' ').trim();
    say.remove();
    write(view, box, i, { words, caption: !!words });
    if (go) view.focus();
  };
  say.addEventListener('input', grow);
  say.addEventListener('blur', () => keep(false));
  say.addEventListener('mousedown', (e) => e.stopPropagation());
  say.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.isComposing || (e.key !== 'Enter' && e.key !== 'Escape')) return;
    e.preventDefault();
    if (e.key === 'Escape') say.value = look.words;
    keep(true);
  });
  pic.querySelector('.nv-pic-frame')!.after(say);
  say.focus();
  say.select();
  grow();
}

async function change(view: EditorView, box: HTMLElement, i: number, how: 'crop' | 'draw'): Promise<void> {
  const w = widgetOf.get(box)!;
  const file = pictureFile(w.all[i].target, w.path);
  if (!file) return;
  const link = await hosts.get(view)?.change(file, how);
  if (link) write(view, box, i, how === 'crop' ? { height: null } : {}, link);
}

const PLACE: { place: Place; name: string; icon: IconName }[] = [
  { place: 'left', name: 'On the left', icon: 'alignLeft' },
  { place: 'center', name: 'In the middle', icon: 'alignCenter' },
  { place: 'right', name: 'On the right', icon: 'alignRight' },
];
function itemsFor(view: EditorView, box: HTMLElement, i: number): MenuItem[] {
  const w = widgetOf.get(box)!;
  const { look, target } = w.all[i];
  const file = pictureFile(target, w.path);
  const host = hosts.get(view);
  const fixed = view.state.readOnly;
  const first = file && madeFrom(file.split('/').pop()!);
  const original = first ? (resolveFile(`${file!.slice(0, file!.lastIndexOf('/') + 1)}${first}`, w.path) ?? resolveFile(first, w.path)) : null;
  const page = view.contentDOM.querySelector('.cm-line')?.clientWidth ?? 640;
  const wide = (width: number | null) => () => write(view, box, i, { width, height: null });
  const one = w.all.length === 1;
  return [
    ...(fixed ? [] : [
      { label: 'Where it stands', icon: 'alignCenter', disabled: !one, submenu: [
        ...PLACE.map((p): MenuItem => ({ label: p.name, icon: p.icon, checked: look.place === p.place, run: () => put(view, box, i, p.place) })),
        { separator: true },
        { label: 'Beside the words, on the left', icon: 'beside', checked: look.place === 'beside-left', run: () => put(view, box, i, 'beside-left') },
        { label: 'Beside the words, on the right', icon: 'beside', checked: look.place === 'beside-right', run: () => put(view, box, i, 'beside-right') },
      ] },
      { label: 'How big', icon: 'fit', disabled: !one, submenu: [
        { label: 'Small', run: wide(Math.round(page / 3)) },
        { label: 'Half the page', run: wide(Math.round(page / 2)) },
        { label: 'As wide as the page', run: wide(Math.round(page)) },
        { separator: true },
        { label: 'Its own size', disabled: !look.width, run: wide(null) },
      ] },
      { label: look.caption ? 'Change the caption' : 'Write a caption', icon: 'caption', run: () => writeCaption(view, box, i) },
      { separator: true },
      { label: 'Crop it…', icon: 'crop', disabled: !file, run: () => void change(view, box, i, 'crop') },
      { label: 'Draw or write on it…', icon: 'pencil', disabled: !file, run: () => void change(view, box, i, 'draw') },
      ...(original ? [{ label: 'Go back to the first picture', icon: 'undo', run: () => write(view, box, i, { height: null }, `![[${original}]]`) }] : []),
      { separator: true },
    ] as MenuItem[]),
    { label: 'Open it by itself', icon: 'external', disabled: !file, run: () => host?.open(target) },
    { label: 'Show it in its folder', icon: 'folder', disabled: !file, run: () => file && host?.reveal(file) },
    ...(fixed ? [] : [{ separator: true }, { label: 'Take it out of the note', icon: 'trash', danger: true, run: () => remove(view, box, i) }] as MenuItem[]),
  ];
}
function bar(view: EditorView, box: HTMLElement, i: number): HTMLElement {
  const w = widgetOf.get(box)!;
  const { look, target } = w.all[i];
  const file = pictureFile(target, w.path);
  const el = node('span', 'nv-pic-bar');
  el.setAttribute('role', 'toolbar');
  el.setAttribute('aria-label', 'This picture');
  el.addEventListener('mousedown', (e) => (e.preventDefault(), e.stopPropagation()));
  const tool = (icon: IconName, name: string, on: boolean, run: (b: HTMLElement) => void, off = false) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.title = name;
    b.setAttribute('aria-label', name);
    b.innerHTML = iconMarkup(icon, 17);
    b.disabled = off;
    if (on) b.setAttribute('aria-pressed', 'true');
    b.addEventListener('click', () => run(b));
    el.append(b);
  };
  const line = () => el.append(document.createElement('i'));
  if (w.all.length === 1) {
    for (const p of PLACE) tool(p.icon, p.name, look.place === p.place, () => put(view, box, i, look.place === p.place ? null : p.place));
    tool('beside', look.place === 'beside-left' ? 'Beside the words, on the other side' : 'Beside the words', isBeside(look.place), () => put(view, box, i, look.place === 'beside-left' ? 'beside-right' : 'beside-left'));
    line();
  }
  tool('caption', 'Caption', look.caption, () => writeCaption(view, box, i));
  tool('crop', 'Crop', false, () => void change(view, box, i, 'crop'), !file);
  tool('pencil', 'Draw or write on it', false, () => void change(view, box, i, 'draw'), !file);
  line();
  tool('more', 'More', false, (b) => openMenu(b, itemsFor(view, box, i)));
  return el;
}

// ── Keys ──

/** The chosen picture in the note: where it is written, and whether its line is only pictures. */
function chosenNow(view: EditorView, path: string): { from: number; to: number; block: boolean; line: { from: number; to: number; number: number }; all: PictureAt[]; i: number } | null {
  const { state } = view;
  const { main } = state.selection;
  if (!main.empty || !view.hasFocus) return null;
  const line = state.doc.lineAt(main.head);
  if (!line.text.includes('![')) return null;
  const only = onlyPictures(line.text, isPicture(path));
  const block = !!only && !(only.length === 1 && isBeside(only[0].look.place));
  const all = only ?? picturesIn(line.text);
  const i = chosenIn(state, line.from, all, block);
  return i < 0 ? null : { from: line.from + all[i].from, to: line.from + all[i].to, block, line, all, i };
}

export function picturesByHand(path: string, host: PictureHost): Extension {
  const on = (fn: (view: EditorView, at: NonNullable<ReturnType<typeof chosenNow>>) => boolean) => (view: EditorView) => {
    if (view.state.readOnly) return false;
    const at = chosenNow(view, path);
    return at ? fn(view, at) : false;
  };
  const go = (view: EditorView, pos: number, pic: number | null = null) => (view.dispatch({ selection: EditorSelection.cursor(pos), effects: choosePicture.of(pic), annotations: settled.of(true), scrollIntoView: true }), true);
  const below = (view: EditorView, line: { to: number }, words = '') => {
    view.dispatch({ changes: { from: line.to, insert: `\n${words}` }, selection: EditorSelection.cursor(line.to + 1 + words.length), effects: choosePicture.of(null), userEvent: 'input', annotations: settled.of(true), scrollIntoView: true });
    return true;
  };
  const step = (by: 1 | -1, line = false) => on((view, { all, i, line: l, block, from, to }) => {
    if (!block) return go(view, by > 0 ? to : from);
    const next = all[i + by];
    if (next && !line) return go(view, l.from + next.from, l.from + next.from);
    if (by > 0) return l.number < view.state.doc.lines ? go(view, view.state.doc.line(l.number + 1).from) : below(view, l);
    return l.number > 1 ? go(view, view.state.doc.line(l.number - 1).to) : true;
  });
  /** Arrows on the way past: the picture on the next line is chosen, not jumped over. */
  const into = (by: 1 | -1, line: boolean) => (view: EditorView): boolean => {
    const { state } = view;
    const { main, ranges } = state.selection;
    if (!main.empty || ranges.length > 1 || state.readOnly) return false;
    const here = state.doc.lineAt(main.head);
    const n = here.number + by;
    if (n < 1 || n > state.doc.lines || (!line && main.head !== (by > 0 ? here.to : here.from))) return false;
    const next = state.doc.line(n);
    const all = next.text.includes('![') ? onlyPictures(next.text, isPicture(path)) : null;
    if (!all || (all.length === 1 && isBeside(all[0].look.place))) return false;
    if (line && state.doc.lineAt(view.moveVertically(main, by > 0).head).number === here.number && view.moveVertically(main, by > 0).head !== main.head) return false;
    const pic = next.from + (by > 0 ? all[0] : all.at(-1)!).from;
    return go(view, pic, pic);
  };
  const both = (...runs: ((view: EditorView) => boolean)[]) => (view: EditorView) => runs.some((run) => run(view));
  const gone = on((view, { from, to }) => (drop(view, from, to), true));
  return [
    pictureChosen,
    isWorking,
    EditorView.updateListener.of((u) => {
      hosts.set(u.view, host);
      if (u.focusChanged && !u.view.hasFocus && u.state.field(isWorking)) {
        // The bar and the caption take the keys without the note losing its place.
        requestAnimationFrame(() => !u.view.dom.contains(document.activeElement) && u.view.dom.isConnected && u.view.dispatch({ effects: working.of(false) }));
      } else if (!u.state.field(isWorking) && u.view.hasFocus && u.transactions.some((tr) => tr.isUserEvent('select') || tr.isUserEvent('input') || tr.isUserEvent('delete'))) queueMicrotask(() => u.view.dom.isConnected && u.view.dispatch({ effects: working.of(true) }));
    }),
    EditorView.domEventHandlers({ focus: (_e, view) => (hosts.set(view, host), false) }),
    EditorView.editorAttributes.of((view) => (chosenNow(view, path) ? { class: 'cm-nv-picked' } : null)),
    Prec.highest(keymap.of([
      { key: 'Backspace', run: gone },
      { key: 'Delete', run: gone },
      { key: 'Enter', run: on((view, { line, block }) => block && below(view, line)) },
      { key: 'ArrowLeft', run: both(step(-1), into(-1, false)) },
      { key: 'ArrowUp', run: both(step(-1, true), into(-1, true)) },
      { key: 'ArrowRight', run: both(step(1), into(1, false)) },
      { key: 'ArrowDown', run: both(step(1, true), into(1, true)) },
      // In a box of a free page Escape is the box's: a line made under the picture would only push its neighbours down.
      { key: 'Escape', run: (v) => !v.state.facet(within) && step(1, true)(v) },
    ])),
    Prec.highest(EditorView.inputHandler.of((view, _from, _to, text) => {
      const at = text && !view.state.readOnly ? chosenNow(view, path) : null;
      if (!at) return false;
      if (at.block) return below(view, at.line, text);
      const gap = /^\s/.test(view.state.sliceDoc(at.to, at.to + 1)) ? 1 : 0;
      view.dispatch({ changes: { from: at.to + gap, insert: (gap ? '' : ' ') + text }, selection: EditorSelection.cursor(at.to + 1 + text.length), effects: choosePicture.of(null), userEvent: 'input.type', annotations: settled.of(true) });
      return true;
    })),
    besideLines(path),
  ];
}

/** Room beside a picture for the words on its line. */
function besideLines(path: string): Extension {
  const build = (state: EditorState): DecorationSet => {
    const out: { from: number; deco: Decoration }[] = [];
    if (!state.doc.length) return Decoration.none;
    for (let i = 1; i <= state.doc.lines; i++) {
      const line = state.doc.line(i);
      const b = besideLine(line.text, path);
      if (b) out.push({ from: line.from, deco: Decoration.line({ class: `cm-nv-beside${b.place === 'beside-right' ? ' is-right' : ''}`, attributes: { style: `--pic:${b.width}px` } }) });
    }
    return Decoration.set(out.map((x) => x.deco.range(x.from)));
  };
  return StateField.define<DecorationSet>({
    create: build,
    update: (value, tr) => (tr.docChanged ? build(tr.state) : value),
    provide: (f) => EditorView.decorations.from(f),
  });
}
