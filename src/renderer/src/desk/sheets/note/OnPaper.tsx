// A note on its paper (9.0): the pages themselves to read, side by side when there is room, and the ends of the pages found
// again a moment after the words change while it is written. Laid out by lib/pages.ts, drawn in the editor by editor/onPaper.ts.

import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { paperBox, wordsOn, type Paper } from '../../../../../shared/paper';
import { drawPages } from '../../../editor/onPaper';
import { edgeWords, layPages, type PageOf } from '../../../lib/pages';
import { editorFor } from '../../../state/layout';
import { pageOf } from '../../../state/paper';
import { showError } from '../../../state/store';

/** The sheet's own measurements, for the stylesheet (desk/css/pages.css). */
export function paperStyle(paper: Paper | null): CSSProperties {
  if (!paper) return {};
  const { w, h, x, y } = paperBox(paper);
  return { '--paper-w': `${w}px`, '--paper-h': `${h}px`, '--paper-x': `${x}px`, '--paper-y': `${y}px` } as CSSProperties;
}

/** A longer note than this is written without its page ends: finding them would hold up the typing. */
const LONGEST = 400_000;

/** While a note is written: where its pages end. Returns how many there are. */
export function usePageEnds(tab: string, path: string, text: string | null, paper: Paper | null, on: boolean, dress: string): number {
  const [count, setCount] = useState(1);
  const key = JSON.stringify(paper);
  useEffect(() => {
    const view = () => editorFor(tab)?.view();
    if (!on || !paper || text === null || text.length > LONGEST) {
      const v = view();
      if (v) drawPages(v, null);
      return;
    }
    let gone = false;
    const wait = setTimeout(() => {
      const o = pageOf(path, text, paper);
      layPages(o, 'starts')
        .then((laid) => {
          const v = view();
          if (gone || !v) return;
          drawPages(v, { paper, title: o.title ?? '', laid, of: text });
          setCount(laid.count);
        })
        .catch(() => undefined);
    }, 350);
    return () => {
      gone = true;
      clearTimeout(wait);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the paper by what it says
  }, [tab, path, text, key, on, dress]);
  return count;
}

/** The words along the top of the first page, above its title. */
export function FirstTop({ paper, count, title }: { paper: Paper; count: number; title: string }) {
  const at = useRef<HTMLDivElement>(null);
  const words = wordsOn(paper, 1).top;
  const said = words?.join('|');
  useEffect(() => {
    at.current?.replaceChildren(...(words ? [edgeWords('top', words, 1, count, title)] : []));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [said, count, title]);
  return <div ref={at} className="paper-first" aria-hidden="true" />;
}

/** The pages to read, put into `into` whenever the note, its paper or its look changes. */
export function usePagesIn(into: React.RefObject<HTMLElement | null>, o: PageOf | null, dress: string): void {
  const key = useMemo(() => o && JSON.stringify(o), [o]);
  useEffect(() => {
    if (!o) return;
    let gone = false;
    layPages(o)
      .then((laid) => !gone && into.current?.replaceChildren(...laid.pages))
      .catch((err) => !gone && showError(err));
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- by what it says
  }, [key, dress]);
  // A sheet narrower than the paper shows the pages smaller, whole, never cut off at the side.
  const wide = o ? paperBox(o.paper).w : 0;
  useEffect(() => {
    const el = into.current;
    if (!el || !wide) return;
    const see = new ResizeObserver(() => el.style.setProperty('--paper-fit', String(Math.min(1, Math.floor((el.clientWidth / (wide + 2)) * 100) / 100 || 1))));
    see.observe(el);
    return () => see.disconnect();
  }, [into, wide]);
}
