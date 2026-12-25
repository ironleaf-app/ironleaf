// The fore-edge of a note: a mark for each heading where it falls in the words, as on the edge of an indexed book, and
// beside them how far down the page has gone. The one being read is green; the pointer (or the keys) opens the list.

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { headingsWithLines } from '../../../../../shared/markdown';
import { downPage } from '../../../../../shared/note-side';
import { lengthOf } from '../../../../../shared/note-shelf';
import { editorsOf } from '../../../state/layout';
import { withoutProps } from './changes';

interface Props {
  text: string;
  path: string;
  title: string;
  within: RefObject<HTMLDivElement | null>;
  reading: boolean;
  onJump(line: number): void;
}

/** The keys to the list of headings, from a command. False when the note in front has none to list. */
export function goToHeadings(): boolean {
  const edge = document.querySelector<HTMLElement>('.d-sheet[data-front] .n-edge');
  const at = edge?.querySelector<HTMLElement>('[aria-current]') ?? edge?.querySelector<HTMLElement>('.n-edge-list > button');
  if (!edge || !at) return false;
  // Shown first: what is hidden can't have the keys. The keys being in it then keep it open.
  edge.dataset.open = '';
  setTimeout(() => {
    at.focus();
    delete edge.dataset.open;
  }, 60);
  return true;
}

/** Up and down the list by its keys; Escape goes back to the words. */
function listKeys(e: KeyboardEvent<HTMLElement>, back: () => void): void {
  const all = [...e.currentTarget.querySelectorAll('button')];
  const at = all.indexOf(document.activeElement as HTMLButtonElement);
  const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }[e.key];
  if (e.key === 'Escape') back();
  else if (to === undefined) return;
  else all[Math.max(0, Math.min(all.length - 1, to))]?.focus();
  e.preventDefault();
  e.stopPropagation();
}

export function Edge({ text, path, title, within, reading, onJump }: Props) {
  const heads = useMemo(() => headingsWithLines(text).filter((h, i) => !(i === 0 && h.text.trim().toLowerCase() === title.trim().toLowerCase())), [text, title]);
  const { words, minutes } = useMemo(() => lengthOf(withoutProps(text)), [text]);
  /** How far down the words each heading falls, from its line. */
  const falls = useMemo(() => {
    const lines = text.split('\n');
    const upTo = (line: number) => lines.slice(0, line).reduce((n, l) => n + l.length + 1, 0);
    const from = text.length - withoutProps(text).length;
    return heads.map((h) => Math.max(0, upTo(h.line) - from) / Math.max(1, text.length - from));
  }, [text, heads]);
  const [at, setAt] = useState(-1);
  /** Minutes still to read; null while all of it is on the page. */
  const [left, setLeft] = useState<number | null>(null);
  const edge = useRef<HTMLElement>(null);
  const list = useRef(heads);
  list.current = heads;

  // Which heading the top of the page has passed, and how far down that is: read once a frame while scrolling, never
  // while still. The fill is set on the element itself, so scrolling draws nothing again.
  useEffect(() => {
    const frameOf = within.current;
    if (!frameOf) return;
    let frame = 0;
    let wait: ReturnType<typeof setTimeout> | undefined;
    const read = (tries = 0) => {
      frame = 0;
      const box = frameOf.querySelector<HTMLElement>(reading ? '.reading' : '.cm-scroller');
      const blocks = reading ? [...(box?.querySelectorAll<HTMLElement>('.reading-body > [data-line]') ?? [])] : [];
      const view = reading ? undefined : editorsOf(path).find((e) => box?.contains(e.view()?.contentDOM ?? null))?.view();
      // The words are often drawn a moment after this is.
      if (!box || !(view || blocks.length)) return void (tries < 20 && (wait = setTimeout(() => read(tries + 1), 100)));
      const page = box.getBoundingClientRect();
      const top = view ? view.documentTop : blocks[0].getBoundingClientRect().top;
      const tall = view ? view.lineBlockAt(view.state.doc.length).bottom : blocks.at(-1)!.getBoundingClientRect().bottom - top;
      let line = -1;
      if (!view) line = Number(blocks.findLast((el) => el.getBoundingClientRect().top <= page.top + 90)?.dataset.line ?? -1);
      else if (box.scrollTop >= 40) line = view.state.doc.lineAt(view.lineBlockAtHeight(page.top + 90 - top).from).number - 1;
      let now = -1;
      list.current.forEach((h, i) => {
        if (h.line <= line) now = i;
      });
      setAt(now);
      const down = downPage(page.top - top, tall, page.height);
      edge.current?.style.setProperty('--down', String(down ?? 1));
      setLeft(down === null ? null : Math.ceil(minutes * (1 - down) - 0.05));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(() => read());
    };
    // Heard on the way down to whichever box scrolls: it is not there yet when a note is first opened.
    frameOf.addEventListener('scroll', onScroll, { passive: true, capture: true });
    const size = new ResizeObserver(onScroll);
    size.observe(frameOf);
    onScroll();
    return () => {
      frameOf.removeEventListener('scroll', onScroll, { capture: true });
      size.disconnect();
      clearTimeout(wait);
      cancelAnimationFrame(frame);
    };
  }, [within, reading, path, heads.length, minutes]);

  // A short note with no headings has nothing to find in it and no way to go.
  if (heads.length < 2 && (minutes < 2 || left === null)) return null;
  const marks = heads.length < 2 ? [] : heads;
  const least = Math.min(...marks.map((h) => h.level));
  const back = () => {
    const editor = reading ? undefined : editorsOf(path)[0];
    if (editor) editor.focus();
    else (document.activeElement as HTMLElement | null)?.blur();
  };
  return (
    <nav ref={edge} className="n-edge" aria-label="On this page">
      <span className="n-edge-marks" data-all={left === null || undefined} aria-hidden="true">
        {marks.map((h, i) => <i key={`${h.line}`} style={{ '--at': falls[i] } as React.CSSProperties} data-deep={Math.min(2, h.level - least)} data-on={i === at || undefined} />)}
      </span>
      {left !== null && minutes > 1 && <small className="n-edge-left">{left > 0 ? <>{left} min<br />left</> : 'The end'}</small>}
      <div className="n-edge-list d-scroll" onKeyDown={(e) => listKeys(e, back)}>
        {marks.map((h, i) => (
          <button key={`${h.line}`} type="button" data-deep={Math.min(3, h.level - least)} aria-current={i === at ? 'location' : undefined} onClick={() => { onJump(h.line); back(); }}>{h.text}</button>
        ))}
        <small>{words.toLocaleString('en-AU')} words, {minutes} {minutes === 1 ? 'minute' : 'minutes'} to read{left !== null && minutes > 1 && left < minutes ? `, ${left || 'none'} left` : ''}</small>
      </div>
    </nav>
  );
}
