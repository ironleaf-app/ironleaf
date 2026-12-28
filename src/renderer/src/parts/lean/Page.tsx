// The note leant back: a drawn copy of it laid over the page, which folds and opens as the scale moves. It starts from
// where every line of the page stands and ends there again, so there is no moment at which one becomes the other.

import { useLayoutEffect, useMemo, useRef, type KeyboardEvent, type MouseEvent } from 'react';
import { A_MINUTE, keepAt, keepOf, LAST_STOP, wordsKept, type Lean } from '../../../../shared/lean';
import { openMenu, type MenuItem } from '../../components/Menu';
import { headerFor } from '../../editor/tabCache';
import { hydrate } from '../../lib/hydrate';
import { wikilinkFromClick } from '../../lib/markdownRender';
import * as A from '../../state/actions';
import { editorFor } from '../../state/layout';
import type { NotePlace } from '../types';
import { Bar } from './Bar';
import { beside, drawnHtml, findPieces } from './draw';
import { Fold, type Hold } from './fold';
import { copyLeft, putLeft, shownText, tickLine, undoIn, weigh, writeAt } from './keep';
import { placeOf, reading, writing, type RealPage } from './real';
import { leanFor, leanTo, letGo, openRest, standAt, type At, type Leaning } from './state';

/** The level at which about as much is left as there are minutes for. */
function levelFor(note: Lean, words: number): number {
  let level = 0;
  while (level < LAST_STOP && wordsKept(note, keepAt(note, level)) > words) level += 0.1;
  return Math.min(LAST_STOP, level);
}

/** A copy of what stands over or under the words: what is typed in a box is no part of a copy, so it is put in. */
function copyOf(el: HTMLElement): HTMLElement {
  const copy = el.cloneNode(true) as HTMLElement;
  const boxes = copy.querySelectorAll('textarea');
  el.querySelectorAll('textarea').forEach((t, i) => (boxes[i].value = t.value));
  for (const x of copy.querySelectorAll('[id]')) x.removeAttribute('id');
  copy.inert = true;
  return copy;
}

interface Stage {
  note: Lean;
  fold: Fold;
  real: RealPage;
}

export default function LeanPage({ lean, ...at }: NotePlace & { lean: Leaning }) {
  const { path, tabId: tab, title, mode, canEdit, isPrivate, onPaper, within } = at;
  const root = useRef<HTMLDivElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage | null>(null);
  /** The line that stays where it is, and where the pointer was when it was chosen. */
  const held = useRef<(Hold & { by: At | null }) | null>(null);
  const expected = useRef(-1);
  const hadKeys = useRef(false);
  const text = shownText(at);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the words are what it is made from
  const note = useMemo(() => weigh(text, at), [text]);
  const { level, minutes, opened } = lean;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- with so many minutes, where the scale stands changes nothing
  const keep = useMemo(() => keepOf(note, lean), [note, minutes, minutes ? 0 : level, opened]);
  const words = useMemo(() => wordsKept(note, new Uint8Array(note.pieces.length).fill(1)), [note]);

  const choose = (piece: number, by: At | null = null) => {
    const { fold } = stage.current!;
    held.current = { piece, y: fold.lineOf(piece).y, by };
  };
  /** The line to keep still: the one under the pointer, the one held before, or the first there is to read. */
  const anchor = (): Hold => {
    const { fold } = stage.current!;
    const by = lean.hold;
    const was = held.current;
    if (by && !(was?.by && Math.hypot(was.by.x - by.x, was.by.y - by.y) < 4)) choose(Math.max(0, fold.pieceAt(by.x, by.y)), by);
    else if (!was) {
      const r = scroll.current!.getBoundingClientRect();
      choose(Math.max(0, fold.pieceAt(sheet.current!.getBoundingClientRect().left + 60, r.top + (scroll.current!.scrollTop ? 72 : 0))));
    }
    return held.current!;
  };

  // The copy is drawn, laid exactly over the page and scrolled to where it was.
  useLayoutEffect(() => {
    const page = within.current!;
    const view = mode === 'live' ? editorFor(tab)?.view() : null;
    const readBox = page.querySelector<HTMLElement>(':scope > .reading');
    const real = view ? writing(view, note, headerFor(tab, path)) : readBox && reading(readBox, note);
    if (!real) return letGo(tab);
    const again = stage.current;
    const [box, over] = [scroll.current!, sheet.current!];
    if (!again) hadKeys.current = real.box.contains(document.activeElement);

    // The bar takes the place of the tools for writing when they are there, and the page keeps its own place.
    const top = page.getBoundingClientRect();
    const tools = page.closest('.n-sheet')?.querySelector(':scope > .n-tools')?.getBoundingClientRect();
    root.current!.style.setProperty('--bar', `${tools ? tools.top - top.top : 0}px`);
    const bar = root.current!.querySelector<HTMLElement>('.x-lean-bar')!;
    box.style.top = `${Math.max(0, (tools ? tools.top - top.top : 0) + bar.offsetHeight)}px`;
    const lay = () => {
      const w = real.words.getBoundingClientRect();
      const css = getComputedStyle(real.words);
      const inner = getComputedStyle(real.words.querySelector('.paper-body') ?? real.words);
      const pad = onPaper && !view ? parseFloat(inner.left) || 0 : parseFloat(css.paddingLeft);
      Object.assign(over.style, { marginLeft: `${w.left - top.left}px`, width: `${w.width}px`, paddingInline: `${pad}px` });
      for (const name of ['--edge', '--out']) over.style.setProperty(name, getComputedStyle(real.box).getPropertyValue(name));
    };
    lay();

    const body = document.createElement('div');
    body.className = 'markdown x-lean-body';
    body.innerHTML = drawnHtml(note, { from: path, interactive: true });
    const head = real.head && copyOf(real.head);
    const foot = real.foot && copyOf(real.foot);
    over.replaceChildren(...[head, body, foot].filter((x) => x !== null));
    if (head) head.style.marginTop = `${real.head!.getBoundingClientRect().top - real.box.getBoundingClientRect().top + real.box.scrollTop}px`;
    const units = findPieces(body, note);
    if (head) units.unshift(beside(head, 0, 'head'));
    if (foot) units.push(beside(foot, note.pieces.length, 'stray'));
    const fold = new Fold(over, body, note, units, box);
    stage.current = { note, fold, real };
    void hydrate(body);

    if (again) {
      // The words changed under it (a tick, somebody else's hand): the same fold of the new ones, where it was.
      again.fold.stop();
      const to = box.scrollTop;
      void fold.show(note.pieces.length === again.note.pieces.length ? again.fold.kept.slice() : keep, { opened, still: true });
      box.scrollTop = to;
    } else {
      const by = lean.hold;
      const caret = view && hadKeys.current ? view.coordsAtPos(view.state.selection.main.head) : null;
      const r = real.box.getBoundingClientRect();
      const from = by ?? (caret && caret.top > r.top + 20 && caret.bottom < r.bottom - 40 ? { x: caret.left, y: caret.top + 4 } : { x: real.words.getBoundingClientRect().left + 60, y: r.top + (real.box.scrollTop > 8 ? 96 : 0) });
      const near = real.pieceAt(from.x, from.y);
      const lead = real.leadOfPiece(near);
      if (lead) box.scrollTop += fold.lineOf(near).y - lead.y;
      const piece = Math.max(0, fold.pieceAt(from.x, from.y));
      const y = real.leadOfPiece(piece)?.y ?? fold.lineOf(piece).y;
      held.current = { piece, y, by };
      box.focus({ preventScroll: true });
      void fold.show(keep, { hold: held.current, from: real.lead });
    }
    expected.current = box.scrollTop;
    const size = new ResizeObserver(lay);
    size.observe(real.words);
    return () => size.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the words draw it; how far back it stands is the next effect's
  }, [note, mode]);

  // Under it the page itself is out of reach. (In the same breath as it is drawn, so the keys can go back to it at once.)
  useLayoutEffect(() => {
    const under = [...within.current!.children].filter((el): el is HTMLElement => el instanceof HTMLElement && el !== root.current && !el.inert);
    for (const el of under) el.inert = true;
    return () => {
      for (const el of under) el.inert = false;
      stage.current?.fold.stop();
      stage.current = null;
      if (hadKeys.current) editorFor(tab)?.focus();
    };
  }, [within, tab]);

  const drawn = useRef(note);
  useLayoutEffect(() => {
    const now = stage.current;
    if (!now) return;
    const { fold, real } = now;
    if (minutes) standAt(tab, levelFor(note, minutes * A_MINUTE));
    if (drawn.current !== note) return void (drawn.current = note);
    if (level || minutes) {
      void fold.show(keep, { hold: anchor(), opened });
      // The mark that was pressed may be gone, and the keys with it.
      if (document.activeElement === document.body) scroll.current!.focus({ preventScroll: true });
      expected.current = scroll.current!.scrollTop;
      return;
    }
    // In again: the page underneath goes to the line first, then every line goes to where the page has it.
    const hold = anchor();
    let here = true;
    void real.bring(hold.piece, hold.y).then(async () => {
      if (!here) return;
      const y = real.leadOfPiece(hold.piece)?.y ?? hold.y;
      if (await fold.show(keep, { hold: { piece: hold.piece, y }, onto: real.lead })) letGo(tab);
    });
    return () => void (here = false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the line held is read when it is needed
  }, [keep, level, minutes]);

  const to = (next: number) => leanTo(tab, path, next);
  const copy = isPrivate ? undefined : () => void copyLeft(at);
  const put = canEdit ? () => putLeft(at) : undefined;
  const write = (piece: number, typed = '') => {
    if (!canEdit) return to(0);
    const { fold } = stage.current!;
    hadKeys.current = false;
    const { y } = fold.lineOf(piece);
    letGo(tab);
    writeAt(tab, placeOf(note, piece, true), y, typed);
  };
  const openHere = (mark: HTMLElement) => {
    const from = Number(mark.dataset.from);
    choose(Math.max(0, from - 1));
    openRest(tab, from, Number(mark.dataset.to));
  };

  const press = (e: MouseEvent<HTMLElement>) => {
    const el = e.target as HTMLElement;
    const mark = el.closest<HTMLElement>('.x-lean-mark');
    if (mark) return openHere(mark);
    const box = el.closest<HTMLInputElement>('input.task-checkbox');
    if (box) {
      if (canEdit) tickLine(at, Number(box.dataset.line));
      else e.preventDefault();
      return;
    }
    const target = wikilinkFromClick(e);
    const tag = el.closest<HTMLElement>('a.tag');
    if (target !== null || tag) {
      e.preventDefault();
      return tag ? A.openTag(tag.dataset.tag ?? '', A.whereNow()) : void A.openLink(target!, path, A.whereNow());
    }
    const copying = el.closest('.code-copy')?.closest('.code-block')?.querySelector('code')?.textContent;
    if (copying) return void navigator.clipboard.writeText(copying);
    if (el.closest('a, button') || !window.getSelection()?.isCollapsed) return;
    const piece = Math.max(0, stage.current!.fold.pieceAt(e.clientX, e.clientY));
    choose(piece);
    to(0);
    // The second press of two falls on the page itself by then: it is still meant for this line.
    if (canEdit) {
      const { y } = held.current!;
      const place = placeOf(note, piece, true);
      const twice = (d: Event) => {
        d.preventDefault();
        d.stopPropagation();
        letGo(tab);
        writeAt(tab, place, y);
      };
      window.addEventListener('dblclick', twice, { capture: true, once: true });
      setTimeout(() => window.removeEventListener('dblclick', twice, { capture: true }), 600);
    }
  };

  /** Up and down the lines that are left. */
  const step = (way: 1 | -1) => {
    const { fold } = stage.current!;
    const lines = note.pieces.flatMap((p, i) => (fold.kept[i] && p.count ? [i] : []));
    const { piece: from } = anchor();
    const now = lines.findIndex((i) => i >= from);
    const piece = lines[Math.min(lines.length - 1, Math.max(0, now + (fold.isAt(from) ? way : 0)))];
    if (piece === undefined) return;
    fold.point(piece);
    choose(piece);
    expected.current = scroll.current!.scrollTop;
  };
  const keys = (e: KeyboardEvent<HTMLElement>) => {
    if ((e.target as HTMLElement).closest('button, a, input') && e.key !== 'Escape') return;
    if (e.key === 'Escape') to(0);
    else if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'z') undoIn(tab, e.shiftKey);
    else if (e.altKey || e.ctrlKey || e.metaKey) return;
    else if (e.key === 'ArrowDown') step(1);
    else if (e.key === 'ArrowUp') step(-1);
    else if (e.key === 'Enter') write(anchor().piece);
    else if (e.key.length === 1 && e.key !== ' ' && mode === 'live') write(anchor().piece, e.key);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  const menu = (e: MouseEvent<HTMLElement>) => {
    if ((e.target as HTMLElement).closest('a')) return;
    e.preventDefault();
    const piece = Math.max(0, stage.current!.fold.pieceAt(e.clientX, e.clientY));
    const items: MenuItem[] = [
      { label: 'Lean in here', icon: 'expand', run: () => (choose(piece), to(0)) },
      { label: 'Write here', icon: 'pencil', disabled: !canEdit, run: () => write(piece) },
      { separator: true },
      ...(copy ? [{ label: 'Copy what’s left', icon: 'copy', run: copy } as MenuItem] : []),
      { label: 'Put it at the top of the note', icon: 'pin', disabled: !put, run: put },
    ];
    openMenu(e, items);
  };

  return (
    <div ref={root} className="x-lean" data-paper={onPaper || undefined} data-from={mode} onKeyDown={keys}>
      <Bar level={level} minutes={minutes} left={wordsKept(note, keep)} words={words} onLevel={to} onMinutes={(m) => leanFor(tab, path, m)} onCopy={copy} onPut={put} onClose={() => to(0)} />
      <div
        ref={scroll}
        className="x-lean-scroll d-scroll"
        tabIndex={-1}
        role="document"
        aria-label={`${title}, leant back`}
        onScroll={(e) => {
          if (Math.abs(e.currentTarget.scrollTop - expected.current) > 1) held.current = null;
        }}
        onClick={press}
        onContextMenu={menu}
      >
        <div ref={sheet} className="x-lean-sheet" />
      </div>
    </div>
  );
}
