// What changes by itself waits until the hand is still: nothing on a page moves under a press about to land.

import { useEffect, useState } from 'react';

const CALM = 700;
let moved = 0;
if (typeof window !== 'undefined') for (const e of ['pointermove', 'pointerdown', 'keydown', 'wheel'] as const) window.addEventListener(e, () => (moved = Date.now()), { capture: true, passive: true });

/** Once the hand is still, now if it is. Gives back what calls it off. */
export function whenStill(run: () => void): () => void {
  let wait: ReturnType<typeof setTimeout> | undefined;
  const look = () => {
    const left = moved + CALM - Date.now();
    if (left <= 0) run();
    else wait = setTimeout(look, left);
  };
  look();
  return () => clearTimeout(wait);
}

/** The value as it was when the hand was last still. */
export function useStill<T>(value: T): T {
  const [shown, setShown] = useState(value);
  useEffect(() => {
    if (Object.is(shown, value)) return;
    return whenStill(() => setShown(() => value));
  }, [shown, value]);
  return shown;
}
