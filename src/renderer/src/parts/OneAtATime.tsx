// What the parts have to say above a note, or under it, one line at a time: ten of them may have something, and a page is for its words.
// The one being read stays until it goes or another is asked for; one that comes in waits until the hand is still.

import { type ReactNode, useCallback, useLayoutEffect, useRef, useState } from 'react';
import { whenStill } from '../desk/kit/still';

export function OneAtATime({ of, under, children }: { /** What they are about: another starts from the first again. */ of: string; under?: boolean; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const front = useRef<Element | null>(null);
  const [at, setAt] = useState({ i: 0, n: 0 });
  const lay = useCallback((step = 0) => {
    const bars = [...(box.current?.children ?? [])].filter((c) => c.classList.contains('n-bar'));
    const was = front.current ? bars.indexOf(front.current) : -1;
    const i = bars.length ? (Math.max(0, was) + step) % bars.length : 0;
    front.current = bars[i] ?? null;
    for (const b of bars) b.toggleAttribute('data-on', b === front.current);
    setAt((a) => (a.i === i && a.n === bars.length ? a : { i, n: bars.length }));
  }, []);
  useLayoutEffect(() => { front.current = null; lay(); }, [lay, of]);
  useLayoutEffect(() => {
    let stop: (() => void) | undefined;
    const seen = new MutationObserver(() => {
      stop?.();
      // With nothing shown there is nothing to press, and one that has gone leaves its place to the next.
      if (!front.current?.isConnected) return lay();
      stop = whenStill(() => lay());
    });
    seen.observe(box.current!, { childList: true });
    return () => { seen.disconnect(); stop?.(); };
  }, [lay]);
  return (
    <div className="n-strips" ref={box} data-under={under} data-many={at.n > 1 || undefined}>
      {children}
      {at.n > 1 && <button type="button" className="n-strips-next" title="The next one" onClick={() => lay(1)}>{at.i + 1} of {at.n}</button>}
    </div>
  );
}
