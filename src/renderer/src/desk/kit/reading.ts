// Something read from the notes and read again when they change, that always arrives: one reading at a time, and what came is
// shown although more has changed since. Starting over at each change would never finish while notes come in from another PC.

import { useEffect, useRef, useState } from 'react';

/** `of` is what it is about: an answer about something else is never shown. `fresh` is what makes it out of date. Null until
 *  the first comes; one that fails leaves what was there. */
export function useReading<T>(of: string | null, fresh: readonly unknown[], read: () => Promise<T>, wait = 900): T | null {
  const [got, setGot] = useState<{ of: string; is: T } | null>(null);
  const now = useRef({ of, read, on: true, busy: false, stale: false, had: null as string | null, timer: undefined as ReturnType<typeof setTimeout> | undefined });
  useEffect(() => {
    const at = now.current;
    at.on = true;
    return () => { at.on = false; clearTimeout(at.timer); at.timer = undefined; };
  }, []);
  useEffect(() => {
    const at = now.current;
    at.of = of;
    at.read = read;
    const go = () => {
      at.timer = undefined;
      if (!at.on || at.of === null) return;
      if (at.busy) { at.stale = true; return; }
      const about = at.of;
      at.busy = true;
      at.stale = false;
      void at.read().then((is) => { at.had = about; if (at.on && at.of === about) setGot({ of: about, is }); }, () => undefined).finally(() => {
        at.busy = false;
        if (at.on && (at.stale || at.of !== about)) soon();
      });
    };
    // What is about something new is read at once; otherwise a moment after the change, and never put off by the next one.
    const soon = () => {
      if (at.had !== at.of) { clearTimeout(at.timer); go(); }
      else at.timer ??= setTimeout(go, wait);
    };
    soon();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [of, wait, ...fresh]);
  return got && got.of === of ? got.is : null;
}
