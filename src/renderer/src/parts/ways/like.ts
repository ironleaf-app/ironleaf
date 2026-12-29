// The finished projects a new job sounds like, and the steps they share: read as somebody types.

import { useEffect, useState } from 'react';
import { askOf } from '../../../../shared/project-ways/asks';
import type { PlanLike } from '../../../../shared/project-ways/like';

/** Null until it is read. What is shown stays while the next is read, so nothing blinks between letters. */
export function usePlanLike(job: string, but: readonly string[] = []): PlanLike | null {
  const [is, setIs] = useState<PlanLike | null>(null);
  const about = askOf(job.trim().replace(/\s+/g, ' ').slice(0, 200), ...but);
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => void window.nv.noticed.ask<PlanLike>('like', about).then((v) => live && v && setIs(v), () => undefined), 250);
    return () => { live = false; clearTimeout(t); };
  }, [about]);
  return is;
}
