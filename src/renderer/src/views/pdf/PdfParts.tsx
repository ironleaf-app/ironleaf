// Around a PDF's pages: small pages down the left, what is highlighted on the right, the line that finds words, the bar
// over selected words and the slip for one highlight. Styles in desk/css/places.css.

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { clipCaption, PDF_COLOURS, sortHighlights, type PdfColour, type PdfHighlight } from '../../../../shared/pdf-highlights';
import { Btn, Find, None, PickOne, Row, Rows, Tool } from '../../desk/kit/parts';
import { isEnterKey } from '../../lib/enterKey';
import { fileUrl } from '../../lib/resolve';
import { minPopupTop } from '../../lib/windowButtons';
import type { PdfDocument } from './pdfDoc';

const COLOUR_WORDS: Record<PdfColour, string> = { yellow: 'Yellow', green: 'Green', blue: 'Blue', pink: 'Pink' };

function Colours({ value, onPick, name }: { value?: PdfColour; onPick(c: PdfColour): void; name: string }) {
  return (
    <span className="pl-inks" role="group" aria-label={name}>
      {PDF_COLOURS.map((c) => <button key={c} type="button" className="pl-hi" data-colour={c} title={COLOUR_WORDS[c]} aria-label={`${name}: ${COLOUR_WORDS[c].toLowerCase()}`} aria-pressed={value === c} onClick={() => onPick(c)} />)}
    </span>
  );
}

export interface Spot { x: number; y: number; above: number }

/** Paper held over the page near some words: above or below them as preferred, the other way without room. */
function Over({ at, prefer, children, name, role, box }: { at: Spot; prefer: 'above' | 'below'; children: ReactNode; name: string; role: 'toolbar' | 'dialog'; box?: React.RefObject<HTMLDivElement | null> }) {
  const own = useRef<HTMLDivElement>(null);
  const ref = box ?? own;
  const [pos, setPos] = useState({ left: at.x, top: at.y });
  useLayoutEffect(() => {
    const { offsetWidth: w, offsetHeight: h } = ref.current!;
    const clear = minPopupTop();
    const up = at.above - h - 8;
    const down = Math.max(clear, at.y);
    const below = at.y + h + 8 < window.innerHeight;
    const goUp = prefer === 'above' ? up > clear || !below : up > clear && !below;
    setPos({ left: Math.max(8, Math.min(window.innerWidth - w - 8, at.x - w / 2)), top: goUp ? Math.max(clear, up) : down });
  }, [at.x, at.y, at.above, prefer]);
  return <div ref={ref} className="pl-over" data-kind={role} style={pos} role={role} aria-label={name} onMouseDown={role === 'toolbar' ? (e) => e.preventDefault() : undefined}>{children}</div>;
}

export function SelectionBar({ at, canEdit, onColour, onNote, onCopy, onQuote }: { at: Spot; canEdit: boolean; onColour(c: PdfColour): void; onNote(): void; onCopy(): void; onQuote(): void }) {
  return (
    <Over at={at} prefer="above" role="toolbar" name="The words you chose">
      {canEdit && <Colours name="Highlight" onPick={onColour} />}
      {canEdit && <Btn kind="quiet" onClick={onNote}>Add a note</Btn>}
      <Btn kind="quiet" onClick={onCopy}>Copy</Btn>
      {canEdit && <Btn kind="quiet" title="At the end of a note you choose, with a link back to this page" onClick={onQuote}>Quote in a note</Btn>}
    </Over>
  );
}

/** One highlight: its colour, your words about it, and what can be done with it. */
export function HighlightCard({ h, at, canEdit, focusNote, onColour, onNote, onCopy, onQuote, onRemove, onOpenNote, onClose }: { h: PdfHighlight; at: Spot; canEdit: boolean; focusNote: boolean; onColour(c: PdfColour): void; onNote(text: string): void; onCopy(): void; onQuote(): void; onRemove(): void; onOpenNote(): void; onClose(): void }) {
  const box = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [note, setNote] = useState(h.note);
  const held = useRef({ note, saved: h.note, onNote });
  held.current.onNote = onNote;
  // Changed in the highlights note meanwhile: shown here, unless something is being typed.
  useEffect(() => {
    if (held.current.note !== held.current.saved) return;
    setNote(h.note);
    Object.assign(held.current, { note: h.note, saved: h.note });
  }, [h.note]);
  const keep = () => {
    clearTimeout(timer.current);
    if (held.current.note === held.current.saved) return;
    held.current.saved = held.current.note;
    held.current.onNote(held.current.note);
  };
  useEffect(() => {
    if (focusNote) field.current?.focus();
    return keep;
  }, []);
  useEffect(() => {
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && !(e.target as Element).closest?.('.d-menu, dialog') && onClose();
    const keys = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('mousedown', away, true);
    window.addEventListener('keydown', keys, true);
    return () => {
      window.removeEventListener('mousedown', away, true);
      window.removeEventListener('keydown', keys, true);
    };
  }, [onClose]);
  return (
    <Over at={at} prefer="below" role="dialog" name={`Highlight on page ${h.page}`} box={box}>
      {h.image ? <img src={fileUrl(h.image)} alt={clipCaption(h.page)} draggable={false} /> : <blockquote>{h.text}</blockquote>}
      {canEdit ? (
        <textarea
          ref={field}
          className="d-box"
          aria-label="Your note about it"
          placeholder="What you think of it"
          value={note}
          onChange={(e) => {
            setNote((held.current.note = e.target.value));
            clearTimeout(timer.current);
            timer.current = setTimeout(keep, 600);
          }}
          onBlur={keep}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey)) return;
            e.preventDefault();
            keep();
            onClose();
          }}
        />
      ) : h.note && <p className="d-said">{h.note}</p>}
      <div className="d-bar">
        {canEdit && <Colours name="Colour" value={h.colour} onPick={onColour} />}
        <span className="d-count">Page {h.page}</span>
        <span className="d-gap" />
        {canEdit && <Tool icon="trash" name="Remove this highlight" onClick={onRemove} />}
      </div>
      <div className="pl-acts">
        <Btn onClick={onCopy}>Copy</Btn>
        {canEdit && <Btn onClick={onQuote}>Quote in a note</Btn>}
        <Btn kind="quiet" title="Where it stands in the highlights note" onClick={() => (keep(), onOpenNote())}>In its note</Btn>
      </div>
    </Over>
  );
}

export function FindBar({ query, count, at, busy, onQuery, onStep, onClose }: { query: string; count: number; at: number; busy: boolean; onQuery(q: string): void; onStep(dir: 1 | -1): void; onClose(): void }) {
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.select(), []);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') onClose();
    else if (isEnterKey(e) && e.target === field.current) onStep(e.shiftKey ? -1 : 1);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  return (
    <div className="pl-pdf-line" role="search" onKeyDownCapture={onKeyDown}>
      <Find value={query} onChange={onQuery} placeholder="Find in this PDF" autoFocus box={field} />
      <span className="d-count" aria-live="polite">{!query.trim() ? '' : busy ? 'Looking' : count ? `${at + 1} of ${count}` : 'Not found'}</span>
      <Btn kind="quiet" title="Shift+Enter" disabled={!count} onClick={() => onStep(-1)}>Before</Btn>
      <Btn kind="quiet" title="Enter" disabled={!count} onClick={() => onStep(1)}>Next</Btn>
      <Btn kind="quiet" onClick={onClose}>Done</Btn>
    </div>
  );
}

const THUMB = 112;

/** One small page, drawn once it comes near. */
function Thumb({ doc, n, ratio, current, onGo }: { doc: PdfDocument; n: number; ratio: number; current: boolean; onGo(): void }) {
  const holder = useRef<HTMLButtonElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = holder.current!;
    let live = true;
    const seen = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      seen.disconnect();
      void doc.getPage(n).then((page) => {
        const c = canvas.current;
        const ctx = c?.getContext('2d');
        if (!live || !c || !ctx) return;
        const viewport = page.getViewport({ scale: (THUMB * Math.min(2, window.devicePixelRatio || 1)) / Math.max(1, page.getViewport({ scale: 1 }).width) });
        c.width = Math.round(viewport.width);
        c.height = Math.round(viewport.height);
        void page.render({ canvasContext: ctx, viewport, background: '#ffffff' }).promise.catch(() => undefined);
      });
    }, { root: el.closest('nav'), rootMargin: '300px 0px' });
    seen.observe(el);
    return () => {
      live = false;
      seen.disconnect();
    };
  }, [doc, n]);
  useEffect(() => {
    if (current) holder.current?.scrollIntoView({ block: 'nearest' });
  }, [current]);
  return (
    <button ref={holder} type="button" onClick={onGo} aria-label={`Page ${n}`} aria-current={current ? 'page' : undefined}>
      <canvas ref={canvas} style={{ width: THUMB, height: Math.round(THUMB * ratio) }} />
      <span className="d-count">{n}</span>
    </button>
  );
}

export function Thumbs({ doc, ratios, current, onGo }: { doc: PdfDocument; ratios: number[]; current: number; onGo(index: number): void }) {
  const walk = (e: KeyboardEvent<HTMLElement>) => {
    const to = e.key === 'ArrowDown' ? 'nextElementSibling' : e.key === 'ArrowUp' ? 'previousElementSibling' : null;
    if (!to) return;
    e.preventDefault();
    (document.activeElement?.[to] as HTMLElement | null)?.focus();
  };
  return <nav className="pl-pdf-rail d-scroll" aria-label="Its pages" onKeyDown={walk}>{ratios.map((r, i) => <Thumb key={i} doc={doc} n={i + 1} ratio={r} current={i === current} onGo={() => onGo(i)} />)}</nav>;
}

/** Everything highlighted, in the order it is read. Pressed, the page goes there; dragged into a note, it is quoted. */
export function HighlightsPanel({ list, noteExists, onGo, onOpenNote, dragText }: { list: PdfHighlight[]; noteExists: boolean; onGo(h: PdfHighlight): void; onOpenNote(): void; dragText(h: PdfHighlight): string }) {
  const [only, setOnly] = useState<PdfColour | 'all'>('all');
  const used = PDF_COLOURS.filter((c) => list.some((h) => h.colour === c));
  const shown = sortHighlights(list).filter((h) => only === 'all' || h.colour === only);
  return (
    <aside className="pl-pdf-marks d-scroll" aria-label="Highlights">
      <header className="d-bar">
        <h2 className="d-sub">Highlights</h2>
        <span className="d-count">{list.length || ''}</span>
        <span className="d-gap" />
        {noteExists && <Btn kind="quiet" onClick={onOpenNote}>Open their note</Btn>}
      </header>
      {used.length > 1 && <PickOne<PdfColour | 'all'> name="Which colour" value={only} onChange={setOnly} of={[{ id: 'all', label: 'All' }, ...used.map((c) => ({ id: c, label: COLOUR_WORDS[c] }))]} />}
      {shown.length ? (
        <Rows name="Highlights">
          {shown.map((h) => (
            <Row
              key={h.id}
              lead={<i className="pl-hi" data-colour={h.colour} aria-hidden="true" />}
              name={`Page ${h.page}`}
              say={h.image ? <img src={fileUrl(h.image)} alt={clipCaption(h.page)} draggable={false} /> : h.text}
              facts={h.note}
              onOpen={() => onGo(h)}
              // Plain Markdown, so it drops into a note, or any program, as words with a link back.
              drag={(e) => {
                e.dataTransfer.setData('text/plain', dragText(h));
                e.dataTransfer.effectAllowed = 'copy';
              }}
            />
          ))}
        </Rows>
      ) : (
        <None title={list.length ? 'None in this colour.' : 'Nothing highlighted yet.'}>Select words on a page and choose a colour. They are kept in a note beside the PDF, and the PDF itself is never changed.</None>
      )}
    </aside>
  );
}
