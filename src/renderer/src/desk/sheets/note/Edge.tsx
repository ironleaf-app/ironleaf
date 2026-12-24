// The fore-edge of a note: a mark for each heading, as on the edge of an indexed book. The one being read is dark; the
// pointer (or the keys) opens the list of them.

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { headingsWithLines } from '../../../../../shared/markdown';
import { editorsOf } from '../../../state/layout';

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
  const words = useMemo(() => (text.replace(/^---\r?\n[\s\S]*?\r?\n---/, '').match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? []).length, [text]);
  const [at, setAt] = useState(-1);
  const list = useRef(heads);
  list.current = heads;

  // Which heading the top of the page has passed: read once a frame while scrolling, never while still.
  useEffect(() => {
    const box = within.current?.querySelector<HTMLElement>(reading ? '.reading' : '.cm-scroller');
    if (!box) return;
    let frame = 0;
    const read = () => {
      frame = 0;
      let line = -1;
      if (reading) {
        const top = box.getBoundingClientRect().top + 90;
        for (const el of box.querySelectorAll<HTMLElement>('.reading-body > [data-line]')) {
          if (el.getBoundingClientRect().top > top) break;
          line = Number(el.dataset.line);
        }
      } else {
        const view = editorsOf(path).find((e) => box.contains(e.view()?.contentDOM ?? null))?.view();
        if (!view || box.scrollTop < 40) line = -1;
        else line = view.state.doc.lineAt(view.lineBlockAtHeight(box.getBoundingClientRect().top + 90 - view.documentTop).from).number - 1;
      }
      let now = -1;
      list.current.forEach((h, i) => {
        if (h.line <= line) now = i;
      });
      setAt(now);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(read);
    };
    box.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => {
      box.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(frame);
    };
  }, [within, reading, path, heads.length]);

  if (heads.length < 2) return null;
  const least = Math.min(...heads.map((h) => h.level));
  const minutes = Math.max(1, Math.round(words / 230));
  const back = () => {
    const editor = reading ? undefined : editorsOf(path)[0];
    if (editor) editor.focus();
    else (document.activeElement as HTMLElement | null)?.blur();
  };
  return (
    <nav className="n-edge" aria-label="On this page">
      <span className="n-edge-marks" aria-hidden="true">
        {heads.slice(0, 40).map((h, i) => <i key={`${h.line}`} data-deep={Math.min(2, h.level - least)} data-on={i === at || undefined} />)}
      </span>
      <div className="n-edge-list d-scroll" onKeyDown={(e) => listKeys(e, back)}>
        {heads.map((h, i) => (
          <button key={`${h.line}`} type="button" data-deep={Math.min(3, h.level - least)} aria-current={i === at ? 'location' : undefined} onClick={() => { onJump(h.line); back(); }}>{h.text}</button>
        ))}
        <small>{words.toLocaleString('en-AU')} words, {minutes} {minutes === 1 ? 'minute' : 'minutes'} to read</small>
      </div>
    </nav>
  );
}
