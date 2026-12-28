// How far down a page the reading has got: opened again, it goes on from there.

import { type RefObject, useEffect, useRef } from 'react';
import { downPage } from '../../../../../shared/note-side';

/** A page is read once its end has been in sight this long. */
const SEEN = 3000;

/** Tells the furthest point reached, 0 to 1, while the page is up. `from` is where it was left; `null` tells nothing. */
export function useFar(words: RefObject<HTMLElement | null>, ready: boolean, from: number | null, tell: (far: number) => void): void {
  const say = useRef(tell);
  say.current = tell;
  useEffect(() => {
    const el = words.current;
    if (!ready || !el || from === null) return;
    // Its own box beside the list, which scrolls by itself, and the sheet both of them are on.
    const sheet = el.closest<HTMLElement>('[data-page-scroll]')!;
    const boxes = [el.closest<HTMLElement>('.pl-look')!, sheet].filter((x) => getComputedStyle(x).overflowY !== 'visible');
    const spot = () => {
      const page = el.getBoundingClientRect();
      const seen = boxes.map((x) => x.getBoundingClientRect());
      const top = Math.max(...seen.map((r) => r.top));
      const bottom = Math.min(...seen.map((r) => r.bottom));
      return { above: top - page.top, over: page.height - (bottom - top), far: downPage(top - page.top, page.height, bottom - top) ?? 0, end: page.bottom <= bottom + 8 };
    };
    if (from > 0) {
      for (const box of boxes) {
        const { above, over } = spot();
        if (over > 0) box.scrollTop += from * over - above;
      }
    }
    let told = from;
    let frame = 0;
    let end = 0;
    const look = () => {
      frame = 0;
      const at = spot();
      if (at.end) end ||= window.setTimeout(() => say.current(1), SEEN);
      else {
        clearTimeout(end);
        end = 0;
        const far = Math.min(0.97, at.far);
        if (far - told >= 0.02) say.current((told = far));
      }
    };
    look();
    const onScroll = () => void (frame ||= requestAnimationFrame(look));
    // Heard on the way down to whichever of them scrolls.
    sheet.addEventListener('scroll', onScroll, { passive: true, capture: true });
    return () => {
      sheet.removeEventListener('scroll', onScroll, { capture: true });
      cancelAnimationFrame(frame);
      clearTimeout(end);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- where it was left is asked once, as the page comes up
  }, [ready]);
}
