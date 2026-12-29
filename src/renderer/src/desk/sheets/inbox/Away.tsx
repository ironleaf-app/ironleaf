// What was put away, week by week: how much, where each thing went, and the way back for what can come back.

import { useMemo, useState } from 'react';
import { isoOf, weekOf } from '../../../../../shared/hub';
import type { Away, AwayRecord } from '../../../../../shared/inbox-away';
import { byWeek, type WeekSum } from '../../../../../shared/pace';
import * as A from '../../../state/actions';
import { Bars, dayShort } from '../../kit/figures';
import { Btn, Cell, Ledger, Row, type Col } from '../../kit/parts';
import { clock } from '../../work/jobs';
import { saidTitle } from '../../work/notes';
import { shortDay } from '../meeting/say';

const COLS: readonly Col[] = [
  { id: 'what', w: 'minmax(0, 1fr)' },
  { id: 'to', w: 'minmax(150px, .5fr)', from: 'm' },
  { id: 'when', w: '92px', from: 'm', end: true },
  { id: 'back', w: '148px', from: 'l', end: true },
];
const dayOf = (x: Away) => isoOf(Date.parse(x.at));

/** How much was put away in each of the last eight weeks, as far back as that is known. */
export const awayWeeks = (r: AwayRecord, today: string): WeekSum[] => byWeek(r.away.map((x) => ({ iso: dayOf(x) })), today, 8, isoOf(Date.parse(r.since)));

export function PutAway({ record, today, canEdit, back, near }: { record: AwayRecord; today: string; canEdit: boolean; back(x: Away): void; near(path: string | undefined): void }) {
  const weeks = useMemo(() => awayWeeks(record, today), [record, today]);
  const now = weekOf(today)[0];
  const [picked, setPicked] = useState('');
  const week = picked || weeks.findLast((w) => w.n)?.week || now;
  const shown = record.away.filter((x) => weekOf(dayOf(x))[0] === week);
  const binned = (x: Away) => x.how === 'deleted' && !x.id.startsWith('line:');
  const open = (x: Away) => (binned(x) ? A.openBin : () => A.openPath(x.path ?? 'Inbox.md'));
  const row = (x: Away) => {
    const to = x.how === 'filed' ? saidTitle(x.to ?? '') || 'Put away' : x.how === 'done' ? 'Done with' : 'Thrown away';
    const day = dayOf(x);
    const when = day === today ? clock(new Date(x.at).toTimeString().slice(0, 5)) : shortDay(day, today);
    const act = binned(x) ? { label: 'Recently deleted', icon: 'trash' as const, run: A.openBin } : canEdit && (x.how !== 'filed' || x.undo) ? { label: 'Put it back', icon: 'undo' as const, run: () => back(x) } : null;
    return (
      <Row
        key={`${x.id} ${x.at}`}
        name={x.words || 'A picture'}
        facts={<span data-below="m">{to}, {when}</span>}
        cells={
          <>
            <Cell from="m">{to}</Cell>
            <Cell from="m" end>{when}</Cell>
            <Cell from="l" end>{act && <Btn kind="quiet" onClick={act.run}>{act.label}</Btn>}</Cell>
          </>
        }
        title={binned(x) ? 'Open Recently deleted' : x.how === 'filed' ? `Open ${to}` : 'Open where it is kept'}
        onOpen={open(x)}
        onNear={() => near(x.how === 'filed' ? x.path : undefined)}
        menu={act ? () => [act] : undefined}
      />
    );
  };
  return (
    <>
      {weeks.filter((w) => w.n > 0).length > 1 && <Bars name="Put away each week" of={weeks.map((w) => ({ id: w.week, label: w.week === now ? 'Now' : dayShort(w.week), n: w.n, part: w.week === now }))} say={(n) => `${n} put away`} value={week} onPick={setPicked} height={72} />}
      <section className="pj-group">
        <h2 className="d-sub">{week === now ? 'This week' : `Week of ${dayShort(week)}`} <span className="d-count">{shown.length || ''}</span></h2>
        {shown.length ? <Ledger name="Put away" cols={COLS} bare short>{shown.map(row)}</Ledger> : <p className="d-said">Nothing was put away.</p>}
      </section>
    </>
  );
}
