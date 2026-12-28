// What was finished lately and how much was written, read once however many pages draw it, and again when the notes
// change. The sums are in src/shared/pace.ts.

import { useEffect, useState } from 'react';
import { isoOf } from '../../../../shared/hub';
import type { PastWork } from '../../../../shared/pace';
import { getState, useApp } from '../../state/store';

let kept: { key: string; data: PastWork } | null = null;
let reading: Promise<void> | null = null;
const listeners = new Set<() => void>();
const keyNow = () => `${getState().revision} ${isoOf(Date.now())}`;

function read(): Promise<void> {
  if (kept?.key === keyNow()) return Promise.resolve();
  reading ??= (async () => {
    const key = keyNow();
    let got = false;
    try {
      kept = { key, data: await window.nv.dayStory.finished(371) };
      got = true;
    } catch {
      // Without it a page draws no weeks; nothing it says depends on them.
      kept ??= { key, data: { since: null, finished: [], wrote: {} } };
    } finally {
      reading = null;
      listeners.forEach((l) => l());
      if (got && kept?.key !== keyNow()) void read();
    }
  })();
  return reading;
}

/** The last year of work finished and written; null until it is read. */
export function usePast(): PastWork | null {
  const revision = useApp((s) => s.revision);
  const [, again] = useState(0);
  useEffect(() => {
    const hear = () => again((n) => n + 1);
    listeners.add(hear);
    return () => void listeners.delete(hear);
  }, []);
  useEffect(() => {
    const wait = setTimeout(() => void read(), kept ? 260 : 0);
    return () => clearTimeout(wait);
  }, [revision]);
  return kept?.data ?? null;
}
