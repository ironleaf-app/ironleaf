// The line that jumps to the parts of a page (a project, Look). It is one line at any width: what doesn't fit is behind More.

import { useLayoutEffect, useRef, useState } from 'react';
import { openMenu } from '../../../components/Menu';

export interface Stop {
  id: string;
  name: string;
  n?: number;
}

/** Room kept for the word More at the end. */
const MORE = 76;

export function Jump({ to, onGo }: { to: readonly Stop[]; onGo(id: string): void }) {
  const box = useRef<HTMLElement>(null);
  const [fits, setFits] = useState(to.length);
  const key = to.map((s) => `${s.name}${s.n ?? ''}`).join('|');
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      const all = [...el.querySelectorAll<HTMLElement>('[data-to]')];
      const gap = parseFloat(getComputedStyle(el).columnGap) || 0;
      const room = el.clientWidth;
      let [used, n] = [0, 0];
      const total = all.reduce((x, b) => x + b.offsetWidth + gap, -gap);
      if (total <= room) return setFits(all.length);
      for (const b of all) {
        used += b.offsetWidth + gap;
        if (used > room - MORE) break;
        n++;
      }
      setFits(Math.max(1, n));
    };
    measure();
    const seen = new ResizeObserver(measure);
    seen.observe(el);
    return () => seen.disconnect();
  }, [key]);
  const rest = to.slice(fits);
  // One part is nothing to jump between.
  if (to.length < 2) return null;
  return (
    <nav ref={box} className="pj-jump" aria-label="Parts of this page">
      {to.map((s, i) => <button key={s.id} type="button" data-to={s.id} data-out={i >= fits || undefined} tabIndex={i >= fits ? -1 : undefined} aria-hidden={i >= fits || undefined} onClick={() => onGo(s.id)}>{s.name}{s.n ? <span className="d-count">{s.n}</span> : null}</button>)}
      {rest.length > 0 && <button type="button" className="pj-jump-more" aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, rest.filter((s) => getComputedStyle(box.current!.querySelector(`[data-to="${CSS.escape(s.id)}"]`)!).display !== 'none').map((s) => ({ label: s.name, hint: s.n ? String(s.n) : undefined, run: () => onGo(s.id) })))}>More</button>}
    </nav>
  );
}
