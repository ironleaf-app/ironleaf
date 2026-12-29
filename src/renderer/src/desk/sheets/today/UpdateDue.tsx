// The update, written on the day: a status note that goes out every so often, already written from the week when its day
// comes, in the shape and the tone of the last ones. Nothing is made until it is opened, and nothing is sent.

import type { NextNote } from '../../../../../preload/parts/again';
import type { WeekFacts } from '../../../../../shared/again';
import { midDay, plainDay } from '../../../../../shared/hub';
import type { Finished } from '../../../../../shared/pace';
import type { TodayData } from '../../../../../shared/today';
import { plural } from '../../../../../shared/words';
import { isDueUpdate, leaveNext, startNext, useNextNotes } from '../../../parts/again/again';
import { weekFor } from '../../../parts/again/week';
import { Btn, Part, Row, Rows } from '../../kit/parts';
import { useReading } from '../../kit/reading';
import { useStill } from '../../kit/still';
import type { AheadView } from '../../work/ahead';
import type { JobsApi } from '../../work/jobs';
import { listWords } from '../meeting/say';

/** What it is written from, in numbers. */
export const heldWords = (n: Record<keyof WeekFacts, number>): string => listWords([
  n.done && `${n.done} done`, n.decided && `${n.decided} settled`, n.moved && `${plural(n.moved, 'day')} moved`, n.risks && `${n.risks} late or waiting`, n.next && `${n.next} to come`,
].filter((x): x is string => !!x));
const counts = (w: WeekFacts) => ({ done: w.done.length, decided: w.decided.length, moved: w.moved.length, risks: w.risks.length, next: w.next.length });

export function UpdateDue({ api, a, finished, data }: { api: JobsApi; a: AheadView | null; finished: readonly Finished[]; data: TodayData | null }) {
  const due = useNextNotes().filter((n) => a && isDueUpdate(n, a.today));
  const keys = due.map((n) => `${n.key} ${n.next}`).join('\n');
  const ready = !!a && !!api.jobs && due.length > 0;
  // It stands above the day's work, so it comes in when the hand is still.
  const weeks = useStill(useReading(ready ? 'updates' : null, [keys, api.jobs, finished, data], async () =>
    new Map(await Promise.all(due.map(async (n): Promise<[string, WeekFacts]> => [n.key, await weekFor(n, { finished, jobs: api.jobs!, a: a!, data, today: a!.today })]))), 400));
  const shown = due.filter((n) => weeks?.has(n.key));
  if (!a || !api.canEdit || !shown.length) return null;
  const open = (n: NextNote) => void startNext(n, weeks!.get(n.key));
  return (
    <Part name={shown.length > 1 ? 'Updates for today' : 'Today’s update'}>
      <Rows name="Updates for today">
        {shown.map((n) => {
          const held = heldWords(counts(weeks!.get(n.key)!));
          return (
            <Row
              key={n.key}
              name={n.title}
              say={held ? `Written from what has happened since ${midDay(plainDay(n.last.day, a.today))}: ${held}.` : `Nothing in your notes has moved since ${midDay(plainDay(n.last.day, a.today))}, so it is only begun.`}
              facts={<span>You write one {n.beat}</span>}
              always
              acts={<Btn onClick={() => open(n)}>Read it</Btn>}
              onOpen={() => open(n)}
              menu={() => [{ label: 'Not this time', icon: 'close', run: () => leaveNext(n, false) }, { label: 'Never for these', icon: 'close', run: () => leaveNext(n, true) }]}
            />
          );
        })}
      </Rows>
    </Part>
  );
}
