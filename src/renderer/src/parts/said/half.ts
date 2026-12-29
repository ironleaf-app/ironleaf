// The half-finished pile, on the window's side: read a moment after the notes change, and one said to be finished stays gone.

import { useEffect, useState } from 'react';
import type { Half } from '../../../../shared/half';
import { showError, toast, useApp } from '../../state/store';

let kept: readonly Half[] | null = null;
const listeners = new Set<() => void>();
const put = (next: readonly Half[]) => { kept = next; listeners.forEach((l) => l()); };
const read = () => window.nv.said.half().then(put, () => undefined);
// Never put off by the next change: while notes come in from another PC there is always a next one.
let wait: ReturnType<typeof setTimeout> | undefined;
const soon = (ms: number): void => void (wait ??= setTimeout(() => { wait = undefined; void read(); }, ms));

/** Null until it is read. */
export function useHalf(): readonly Half[] | null {
  const revision = useApp((s) => s.revision);
  const [, again] = useState(0);
  useEffect(() => {
    const hear = () => again((n) => n + 1);
    listeners.add(hear);
    return () => void listeners.delete(hear);
  }, []);
  useEffect(() => soon(kept ? 900 : 250), [revision]);
  return kept;
}

/** It is finished as it is: not in the pile again, unless it is written in and stops somewhere else. */
export function finishedAsIs(h: Half): void {
  const was = kept ?? [];
  put(was.filter((x) => x.key !== h.key));
  void window.nv.said.gone(h.key, false).then(() => toast(`“${h.title}” is finished as it is.`, { label: 'Undo', run: () => void window.nv.said.gone(h.key, true).then(read, showError) }), (e) => (put(was), showError(e)));
}
