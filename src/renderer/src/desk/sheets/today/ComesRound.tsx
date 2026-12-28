// Work that comes round: done in step before, about due again, and written down nowhere. One press puts it on today.

import { useMemo, useState } from 'react';
import { beatWords } from '../../../../../shared/again/runs';
import { addDays, daysApart } from '../../../../../shared/hub';
import { plainText } from '../../../../../shared/plain-text';
import { comesRound, type Round } from '../../../../../shared/usual';
import { openMenu } from '../../../components/Menu';
import { today } from '../../../parts/days/known';
import * as A from '../../../state/actions';
import { useApp } from '../../../state/store';
import { Btn } from '../../kit/parts';
import { useJobs } from '../../work/jobs';
import { usePast } from '../../work/past';
import { addFor } from './add';
import { cap, Line } from './Line';
import { some } from './say';

const KEPT = 'nv:round';
/** What wasn't wanted: until that day, or never ("9999"). */
const readKept = (): Record<string, string> => {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEPT) ?? '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, string>) : {};
  } catch {
    return {};
  }
};
const often = (r: Round): string => (r.beat === 'week' ? 'every week' : r.beat === 'fortnight' ? 'every 2 weeks' : r.beat === 'month' ? 'every month' : r.beat === 'quarter' ? 'every 3 months' : r.beat === 'year' ? 'every year' : `every ${Math.round(r.gap)} days`);

export function ComesRound() {
  const canEdit = useApp((s) => s.canEdit);
  const { jobs } = useJobs();
  const past = usePast();
  const [left, setLeft] = useState(readKept);
  const now = today();
  const all = useMemo(() => {
    if (!jobs || !past) return [];
    return comesRound(past.finished, jobs.filter((j) => !j.t.done).map((j) => j.t.words), now);
  }, [jobs, past, now]);
  const leave = (r: Round, till: string) => {
    const next = { ...Object.fromEntries(Object.entries(readKept()).filter(([, d]) => d >= now)), [r.key]: till };
    localStorage.setItem(KEPT, JSON.stringify(next));
    setLeft(next);
  };
  const due = all.filter((r) => !(left[r.key] >= now));
  if (!canEdit || !due.length) return null;
  return (
    <>
      {due.slice(0, 2).map((r) => {
        const words = plainText(r.words);
        const since = daysApart(r.last, now);
        // Until about when it would come round after this.
        const skip = () => leave(r, addDays(now, Math.max(2, Math.round(r.gap * 0.6))));
        return (
          <Line
            key={r.key}
            say={`${cap(words)}: it comes round about now.`}
            more={`You do it ${beatWords(r)}, and last did ${since > 13 ? `${Math.round(since / 7)} weeks` : some(since, 'day')} ago. Nothing says it is due again.`}
            open={(e) => A.openPath(r.path, { where: A.whereOf(e) })}
            always
            acts={
              <>
                <Btn kind="quiet" aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, [{ label: 'Not this time', icon: 'close', run: skip }, { label: 'Never for this', icon: 'close', run: () => leave(r, '9999-12-31') }, { label: `Have it come back ${often(r)}`, icon: 'history', run: () => void addFor(`${words} 🔁 ${often(r)}`, now, now) }])}>Not now</Btn>
                <Btn onClick={() => void addFor(words, now, now)}>Add it for today</Btn>
              </>
            }
          />
        );
      })}
    </>
  );
}
