// How sure each of a project's dates is, for the line of its days, its key dates and the days to come in Ahead: all three go
// by what already decides its finish (desk/sheets/projects/Ends.tsx).

import { useMemo } from 'react';
import { decides } from '../../../../shared/decides';
import { plainText } from '../../../../shared/plain-text';
import type { HubModel } from '../../../../shared/project-hub';
import { sureEnd, sureOf, type HowSure } from '../../../../shared/project-ways/sure';
import type { ThenNow } from '../../../../shared/then-now';
import { isoDay } from '../../../../shared/timeline';
import type { Ending, Paced } from '../../desk/sheets/projects/Ends';

export type SureBy = ReadonlyMap<string, HowSure>;
export const NONE_SURE: SureBy = new Map();
const wordsOf = (of: Paced): Map<string, string> => new Map([...of.jobs].map(([key, j]) => [key, plainText(j.info.title || j.t.words)]));

/** By the date's own id; 'due' is the last day. */
export function useSure(of: Paced | null, ending: Ending | null, hub: HubModel | null, since: ThenNow | null): SureBy {
  return useMemo(() => {
    const out = new Map<string, HowSure>();
    if (!of || !hub) return out;
    const words = wordsOf(of);
    const put = (id: string, is: HowSure | null) => void (is && out.set(id, is));
    if (ending?.due && ending.due >= of.today) put('due', sureEnd(ending.is));
    for (const m of hub.upcoming) {
      const day = isoDay(m.day!);
      if (day === ending?.due) { put(m.id, sureEnd(ending.is)); continue; }
      const was = since?.changes.find((c) => c.is === 'moved' && !c.end && c.what.toLowerCase() === plainText(m.what).trim().toLowerCase())?.was;
      put(m.id, sureOf({ id: m.id, words: m.what, day, ...(typeof was === 'string' ? { first: was } : {}) }, of.steps, words, of.went, of.today));
    }
    return out;
  }, [of, ending, hub, since]);
}
/** One date of any project, away from its page. */
export function sureFor(of: Paced, date: { id: string; words: string; day: string; end: boolean }): HowSure | null {
  if (!date.end) return sureOf(date, of.steps, wordsOf(of), of.went, of.today);
  const is = decides(of.steps, of.went, of.today, date.day);
  return is && is.counted >= 3 && is.none.length <= is.counted ? sureEnd(is) : null;
}
