// What is written in the margin of a note, each level with its line and moving with the page. Where the page has room
// beside its words they stand in it; where it hasn't, a mark stands at the line's end and opens the one it is for.

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { placeAnchor } from '../../../../shared/comments';
import { marginWords } from '../../../../shared/margins';
import { lineOn } from '../../editor/onPage';
import { Icon } from '../../components/Icon';
import { openMenu } from '../../components/Menu';
import { Btn, Tool } from '../../desk/kit/parts';
import { plainLine } from '../../desk/words';
import { loadComments, usePanel } from '../../state/comments';
import { editorsOf, useEditorsVersion } from '../../state/layout';
import { openSingle } from '../../state/actions';
import type { NotePlace } from '../types';
import { editMargin, keepMargin, leaveMargin, makeComment, marginThreads, openMargin, takeOff, useMarginNow } from './margins';

/** The least a line of the margin can be and still be read, the most it should be, and what the fore-edge needs. */
const LEAST = 220;
const MOST = 268;
const EDGE = 40;
const GAP = 24;
const BETWEEN = 14;

function Write({ words, onKeep }: { words: string; onKeep(words: string): void }) {
  const box = useRef<HTMLTextAreaElement>(null);
  const done = useRef(false);
  useEffect(() => {
    const el = box.current;
    el?.focus({ preventScroll: true });
    el?.setSelectionRange(el.value.length, el.value.length);
  }, []);
  const end = (how: () => void) => { if (!done.current) { done.current = true; how(); } };
  const keys = (e: KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'Escape') (e.preventDefault(), end(leaveMargin));
    else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) (e.preventDefault(), end(() => onKeep(box.current!.value)));
  };
  return (
    <>
      <textarea ref={box} className="d-box" defaultValue={words} aria-label="Write in the margin" placeholder="Beside this line" onKeyDown={keys} onBlur={(e) => !(e.relatedTarget as Element | null)?.closest('.h-beside-acts') && document.hasFocus() && end(() => onKeep(e.target.value))} />
      <div className="h-beside-acts">
        <Btn kind="quiet" onClick={() => end(leaveMargin)}>Leave it</Btn>
        <Btn kind="main" title="Ctrl+Enter" onClick={() => end(() => onKeep(box.current!.value))}>Keep</Btn>
      </div>
    </>
  );
}

export default function Beside(at: NotePlace) {
  const { path, mode, text, within, onPaper, free, canEdit } = at;
  const { version } = usePanel();
  const eds = useEditorsVersion();
  const now = useMarginNow();
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [room, setRoom] = useState(0);
  const cards = useRef(new Map<string, HTMLElement>());
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => void loadComments(path), [path]);

  const writing = now.path === path ? now.writing : null;
  const open = now.path === path ? now.open : null;
  const all = marginThreads(path).map((t) => ({ id: t.id, anchor: t.anchor, words: marginWords(t) }));
  const list = writing === 'new' && now.anchor ? [...all, { id: 'new', anchor: now.anchor, words: '' }] : all;
  const any = list.length > 0;
  // By the words as they are read a few times a second: a line being typed in is never said to be gone.
  const gone = new Set(all.filter((m) => !placeAnchor(text, m.anchor)).map((m) => m.id));

  // The box the words scroll in: the editor's own, or the page being read. It comes a moment after this does.
  useEffect(() => {
    if (!any) return setHost(null);
    let wait: ReturnType<typeof setTimeout> | undefined;
    const look = (tries = 0) => {
      const root = within.current;
      const next = !root ? null : mode === 'reading' ? root.querySelector<HTMLElement>('.reading-page') : root.querySelector<HTMLElement>('.cm-editor:not(.cm-editor .cm-editor) > .cm-scroller');
      if (next) setHost(next);
      else if (tries < 30) wait = setTimeout(() => look(tries + 1), 100);
    };
    look();
    return () => clearTimeout(wait);
  }, [any, mode, path, eds, within]);

  const place = useRef(() => {});
  place.current = () => {
    const layer = box.current;
    if (!host?.isConnected || !layer) return;
    const reading = mode === 'reading';
    const view = reading ? undefined : editorsOf(path).find((e) => host.contains(e.view()?.contentDOM ?? null))?.view();
    if (!reading && !view) return;
    const doc = view ? view.state.doc.toString() : text;
    const scroller = reading ? host.closest<HTMLElement>('.reading') ?? host.parentElement! : host;
    const from = host.getBoundingClientRect();
    const words = (reading ? host.querySelector('.reading-body') ?? host : view!.contentDOM).getBoundingClientRect();
    const wide = scroller.clientWidth;
    const pad = Math.min(92, Math.max(38, wide * 0.074));
    // By what the words may take of a page this wide, never by where they stand now: making room moves them, and the
    // answer mustn't change because of what it did.
    const most = parseFloat(getComputedStyle(reading ? host : view!.contentDOM).maxWidth);
    const col = Math.min(Number.isFinite(most) ? most : words.width, wide - 2 * pad);
    const spare = onPaper || free ? 0 : Math.floor(Math.max((wide - col) / 2, wide - pad - col) - EDGE - GAP);
    // A scroll bar that comes or goes with the change is allowed for.
    const next = spare >= (room ? LEAST - 20 : LEAST) ? Math.min(spare, MOST) : 0;
    if (next !== room) setRoom(next);
    const x = words.right - from.left + (reading ? 0 : host.scrollLeft);
    const rows = reading ? [...host.querySelectorAll<HTMLElement>('.reading-body [data-line]')] : [];
    const tops = list.map((m) => {
      const where = placeAnchor(doc, m.anchor)?.from ?? Math.min(m.anchor.start, doc.length);
      let y = 0;
      let tall = 0;
      // On a free page, beside the box its line is in.
      let right = x;
      if (view) {
        const line = lineOn(view, Math.min(where, view.state.doc.length));
        y = line.top - from.top + host.scrollTop;
        tall = line.height;
        if (free) right = line.right - from.left + host.scrollLeft;
      } else {
        const line = doc.slice(0, where).split('\n').length - 1;
        const el = rows.findLast((r) => Number(r.dataset.line) <= line);
        const at = el?.getBoundingClientRect();
        if (at) (y = at.top - from.top, tall = at.height);
        if (at && free) right = at.right - from.left;
      }
      return { id: m.id, y, tall, right };
    }).toSorted((a, b) => a.y - b.y);
    let below = -Infinity;
    for (const { id, y, tall, right } of tops) {
      const card = cards.current.get(id);
      const mark = layer.querySelector<HTMLElement>(`[data-mark="${id}"]`);
      if (mark) (mark.style.left = `${right}px`, mark.style.top = `${y}px`);
      if (!card) continue;
      // Under the whole of its line, so it never lies over the words it is about.
      const top = next ? Math.max(y, below) : y + Math.max(28, tall) + 4;
      card.style.top = `${top}px`;
      card.style.left = next ? `${x + GAP}px` : `${Math.max(0, right - Math.min(300, words.width))}px`;
      card.style.width = `${next || Math.min(300, words.width)}px`;
      card.dataset.placed = '';
      below = top + card.offsetHeight + BETWEEN;
    }
  };

  // The page itself makes the room: its words move over only as far as they must. Before anything is placed beside them.
  useLayoutEffect(() => {
    const el = within.current;
    if (!el || !any || !host) return;
    el.dataset.margins = room ? 'room' : 'marks';
    editorsOf(path).forEach((e) => e.view()?.requestMeasure());
    return () => void delete el.dataset.margins;
  }, [room, any, host, within, path]);

  // Where each stands is worked out when it is drawn, and again as the page is written, scrolled or resized.
  useLayoutEffect(() => {
    if (!host) return;
    let frame = 0;
    const soon = () => { frame ||= requestAnimationFrame(() => { frame = 0; place.current(); }); };
    place.current();
    const size = new ResizeObserver(soon);
    size.observe(host);
    const inner = host.querySelector('.cm-content, .reading-body');
    if (inner) size.observe(inner);
    const roll = mode === 'reading' ? host.closest('.reading') : host;
    roll?.addEventListener('scroll', soon, { passive: true });
    const late = setTimeout(soon, 400);
    return () => { cancelAnimationFrame(frame); clearTimeout(late); size.disconnect(); roll?.removeEventListener('scroll', soon); };
  }, [host, mode, room, any, path]);
  useLayoutEffect(() => place.current(), [text, version, writing, open, list.length]);
  // The one being written is in sight with its two presses, however low its line stands.
  useEffect(() => { if (writing) cards.current.get(writing)?.scrollIntoView({ block: 'nearest' }); }, [writing, host]);

  const lit = (id: string, on: boolean) => within.current?.querySelectorAll(`[data-margin-of="${id}"]`).forEach((el) => el.toggleAttribute('data-on', on));
  if (!any || !host) return null;
  const menu = (id: string) => [
    { label: 'Change it', icon: 'pencil' as const, disabled: !canEdit, run: () => editMargin(path, id) },
    { label: 'Make it a comment', icon: 'chat' as const, disabled: !canEdit, run: () => makeComment(path, id) },
    { label: 'All margins', icon: 'notes' as const, run: () => openSingle('margins', 'tab') },
    { separator: true as const },
    { label: 'Take it off', icon: 'trash' as const, danger: true, disabled: !canEdit, run: () => takeOff(path, id) },
  ];
  return createPortal(
    <div ref={box} className="h-beside" data-in={room ? 'margin' : 'float'}>
      {!room && list.map((m) => (
        <button key={m.id} type="button" className="h-beside-mark" data-mark={m.id} aria-expanded={open === m.id} aria-label={`In the margin of “${plainLine(m.anchor.quote)}”`} title="Something is written beside this line" onClick={() => openMargin(path, open === m.id ? null : m.id)}>
          <Icon name="alignRight" size={14} />
        </button>
      ))}
      {list.filter((m) => room || m.id === open || m.id === writing).map((m) => (
        <aside
          key={m.id}
          ref={(el) => void (el ? cards.current.set(m.id, el) : cards.current.delete(m.id))}
          className="h-beside-one"
          aria-label={`In the margin of “${plainLine(m.anchor.quote)}”`}
          data-writing={writing === m.id || undefined}
          onPointerEnter={() => lit(m.id, true)}
          onPointerLeave={() => lit(m.id, false)}
        >
          {writing === m.id ? (
            <Write words={m.words} onKeep={(w) => keepMargin(path, w)} />
          ) : (
            <>
              <p onDoubleClick={() => canEdit && editMargin(path, m.id)}>{m.words}{gone.has(m.id) && <small className="d-facts">The line it was beside is gone</small>}</p>
              <Tool icon="more" name="More about this one" onClick={(e) => openMenu(e.currentTarget, menu(m.id))} />
            </>
          )}
        </aside>
      ))}
    </div>,
    host,
  );
}
