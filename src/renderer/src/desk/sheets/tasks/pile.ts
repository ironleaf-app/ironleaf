// Several tasks chosen at once in a list: Ctrl with a click for one more, Shift for all between.

import { useRef, useState } from 'react';
import type { Job } from '../../work/jobs';

export function usePile(flat: readonly Job[]) {
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const last = useRef<string | null>(null);
  const choose = (key: string, shift: boolean) => {
    const from = flat.findIndex((j) => j.t.key === last.current);
    const to = flat.findIndex((j) => j.t.key === key);
    setChosen((was) => {
      const next = new Set(was);
      if (shift && from >= 0) for (const j of flat.slice(Math.min(from, to), Math.max(from, to) + 1)) next.add(j.t.key);
      else if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
    last.current = key;
  };
  return { chosen, choose, setChosen: (keys: Iterable<string> = []) => setChosen(new Set(keys)), pile: flat.filter((j) => chosen.has(j.t.key)) };
}
