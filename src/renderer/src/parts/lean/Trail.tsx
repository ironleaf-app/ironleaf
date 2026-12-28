// The headings you are under, in one line at the top edge of the page once they have scrolled off it. Each goes back to its
// place. It gives way to a heading coming up under it, and to a line that is being written on.

import { useEffect, useMemo, useRef, useState } from 'react';
import { trailTo } from '../../../../shared/lean-short';
import { headingsWithLines } from '../../../../shared/markdown';
import { editorFor } from '../../state/layout';
import type { NotePlace } from '../types';

const TALL = 30;

export function Trail({ text, title, mode, tabId, within, jump }: NotePlace) {
  const heads = useMemo(() => headingsWithLines(text).filter((h, i) => !(i === 0 && h.text.trim().toLowerCase() === title.trim().toLowerCase())), [text, title]);
  const [under, setUnder] = useState<number[]>([]);
  const strip = useRef<HTMLElement>(null);
  const list = useRef(heads);
  list.current = heads;

  useEffect(() => {
    const page = within.current;
    if (!page || heads.length < 2) return setUnder([]);
    let frame = 0;
    const read = () => {
      frame = 0;
      const box = page.querySelector<HTMLElement>(mode === 'reading' ? ':scope > .reading' : '.cm-scroller');
      const view = mode === 'reading' ? null : editorFor(tabId)?.view();
      const all = list.current;
      if (!box || (mode === 'live' && !view)) return;
      const { top } = box.getBoundingClientRect();
      const spot = (line: number): { top: number; bottom: number } | undefined => {
        if (!view) return box.querySelector(`:is(h1, h2, h3, h4, h5, h6)[data-line="${line}"]`)?.getBoundingClientRect();
        if (line >= view.state.doc.lines) return undefined;
        const b = view.lineBlockAt(view.state.doc.line(line + 1).from);
        return { top: view.documentTop + b.top, bottom: view.documentTop + b.bottom };
      };
      let past = -1;
      let clear = box.scrollTop > TALL;
      for (const h of clear ? all : []) {
        const at = spot(h.line);
        if (!at) continue;
        if (at.bottom <= top + 2) past = h.line;
        else {
          clear = at.top > top + TALL;
          break;
        }
      }
      const caret = view?.hasFocus ? view.coordsAtPos(view.state.selection.main.head) : null;
      if (caret && caret.bottom > top && caret.top < top + TALL + 4) clear = false;
      const next = clear && past >= 0 ? trailTo(all, past).map((h) => all.indexOf(h)) : [];
      setUnder((was) => (was.join() === next.join() ? was : next));
      const words = view?.contentDOM ?? box.querySelector<HTMLElement>('.reading-body, .paper-sheet');
      if (words && next.length) {
        const from = page.getBoundingClientRect();
        strip.current?.style.setProperty('--from', `${words.getBoundingClientRect().left + parseFloat(getComputedStyle(words).paddingLeft) - from.left}px`);
        strip.current?.style.setProperty('--top', `${top - from.top}px`);
      }
    };
    const soon = () => void (frame ||= requestAnimationFrame(read));
    page.addEventListener('scroll', soon, { passive: true, capture: true });
    page.addEventListener('keyup', soon);
    page.addEventListener('pointerup', soon);
    const size = new ResizeObserver(soon);
    size.observe(page);
    soon();
    return () => {
      page.removeEventListener('scroll', soon, { capture: true });
      page.removeEventListener('keyup', soon);
      page.removeEventListener('pointerup', soon);
      size.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [within, mode, tabId, heads]);

  // What it said last stays in it while it fades.
  const last = useRef<number[]>([]);
  if (under.length) last.current = under;
  if (heads.length < 2) return null;
  return (
    <nav ref={strip} className="x-lean-trail" aria-label="The part you are in" data-on={!!under.length || undefined} inert={!under.length}>
      {last.current.flatMap((i) => (heads[i] ? [<button key={i} type="button" title={`Go to ${heads[i].text}`} onClick={() => jump(heads[i].line)}>{heads[i].text}</button>] : []))}
    </nav>
  );
}
