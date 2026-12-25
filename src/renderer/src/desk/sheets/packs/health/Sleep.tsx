// Sleep: last night, the month behind it a bar a night, and each night with its figures changed where they stand.

import { useState } from 'react';
import { addDays, dayWords, entryOn, summarise, seriesOf, todayIso, valueWords, type Measure } from '../../../../../../shared/health';
import { byWeekday, daysSum, weekdayAt } from '../../../../../../shared/health-sums';
import { WEEKDAYS } from '../../../../../../shared/work-modules';
import { plural } from '../../../../../../shared/words';
import { Bars, dayShort, Lines, Trail } from '../../../kit/figures';
import { Facts, Numbers } from '../../../kit/pack';
import { Btn, Part } from '../../../kit/parts';
import { useApp } from '../../../../state/store';
import { Ledger } from '../ledger';
import { Change } from '../pw/parts';
import { dayLong, DayStep } from '../self/days';
import { numberIn, Put } from '../self/Put';
import { figure } from './aims';
import { Asks } from './Answer';
import { HealthSheet, type HealthProps } from './Sheet';
import { H } from './useHealth';

const NIGHTS = 30;

export function SleepPage(p: HealthProps) {
  const { db, act } = p;
  const canEdit = useApp((s) => s.canEdit);
  const today = todayIso();
  const [day, setDay] = useState(today);
  const [which, setWhich] = useState<'all' | 'reached' | number>('all');
  const asks = db.measures.filter((m) => m.group === 'sleep' && !m.archived);
  const hours = asks.find((m) => m.id === 'sleep') ?? asks.find((m) => m.kind === 'number');
  const well = asks.find((m) => m.kind === 'scale');
  const aim = db.targets.sleep ?? null;
  const nights = hours ? Array.from({ length: NIGHTS }, (_, i) => addDays(today, i - NIGHTS + 1)).map((d) => ({ day: d, n: entryOn(db, hours.id, d)?.n ?? null })) : [];
  const sum = daysSum(nights, aim);
  const week = byWeekday(nights);
  const night = hours && entryOn(db, hours.id, today);
  const felt = well ? seriesOf(db, well.id, nights[0]?.day, today) : [];
  const numbers = [
    night?.n !== undefined && { id: 'last', n: `${figure(night.n)} h`, label: 'last night' },
    sum.days > 1 && { id: 'all', n: `${figure(sum.average)} h`, label: `a night, the last ${sum.days}` },
    aim && sum.days > 1 && { id: 'reached', n: sum.reached, label: `of ${sum.days} nights at ${figure(aim)} h or more` },
    well && felt.length > 1 && { id: 'felt', n: figure(summarise(felt).average!), label: `of ${well.max ?? 10}, ${well.name.toLowerCase()}`, draw: <Trail name={`${well.name}, the last ${felt.length}`} of={nights.map((d) => entryOn(db, well.id, d.day)?.n ?? null)} /> },
  ];
  const goes: Record<string, () => void> = { last: () => setDay(today), all: () => setWhich('all'), reached: () => setWhich(which === 'reached' ? 'all' : 'reached'), felt: () => setWhich('all') };
  const list = nights.filter((d) => d.n !== null && (which === 'all' || (which === 'reached' ? d.n >= aim! : weekdayAt(d.day) === which))).toReversed();
  const put = (m: Measure, d: string) => (v: string) => act(H().entry(m.id, d, v || null));
  return (
    <HealthSheet
      tab={p.tab}
      here="sleep"
      lede={night ? undefined : 'Last night isn’t written down yet.'}
      acts={<DayStep day={day} onDay={setDay} />}
      top={
        sum.days > 1 && (
          <>
            <Numbers name="Sleep in numbers" of={numbers} value={which === 'reached' ? 'reached' : undefined} onChange={(id) => goes[id]()} />
            <Part name={`Hours slept, the last ${NIGHTS} nights`}>
              <Bars name="Hours slept each night" of={nights.map((d) => ({ id: d.day, label: dayShort(d.day), n: d.n ?? 0, tone: aim && (d.n ?? 0) >= aim ? 'ok' : undefined }))} say={(n) => (n ? `${figure(n)} h` : 'nothing written down')} short={(n) => (n ? figure(n) : '')} aim={aim ?? undefined} value={day} onPick={setDay} />
            </Part>
          </>
        )
      }
    >
      <div className="d-spread ps-two">
        <div>
          <Part name={day === today ? 'Last night' : `The night before ${dayLong(day, today)}`}>
            {asks.length ? <Asks name="The night" of={asks} day={day} db={db} act={act} /> : <p className="d-said">Nothing about sleep is kept. Add something to keep under Settings, in the menu.</p>}
            <div className="ps-over">
              <Facts of={[['What you are after', <Put name="Hours a night you are after" kind="number" add="Set one" value={aim?.toString() ?? ''} shown={`${aim} h`} onSave={(v) => void act(H().settings({ targets: { sleep: numberIn(v) } }))} />]]} />
            </div>
          </Part>
          {week.length > 0 && (
            <Part name="By the day of the week">
              <Lines
                name="Hours slept on average, by the day you woke"
                of={week.map((n, at) => ({ id: String(at), name: WEEKDAYS[at], n, say: `${figure(n)} h`, mark: aim ?? undefined }))}
                marks={aim ? 'What you are after' : undefined}
                value={String(which)}
                onPick={(id) => setWhich(which === Number(id) ? 'all' : Number(id))}
              />
            </Part>
          )}
        </div>
        {hours && list.length > 0 && (
          <Part name="Night by night" count={which === 'all' ? list.length : which === 'reached' ? `${list.length} at ${figure(aim!)} h or more` : plural(list.length, WEEKDAYS[which])} acts={which !== 'all' && <Btn kind="quiet" onClick={() => setWhich('all')}>All of them</Btn>}>
            <Ledger
              name="Nights"
              first="Night"
              of={list}
              id={(d) => d.day}
              title={(d) => dayWords(d.day)}
              by={(d) => d.day}
              open={(d) => setDay(d.day)}
              cap={10}
              cols={[
                { name: 'Slept', n: true, by: (d) => d.n, cell: (d) => <Change name={`Hours slept, ${dayWords(d.day)}`} kind="number" value={String(d.n)} shown={`${figure(d.n!)} h`} save={put(hours, d.day)} /> },
                ...(aim ? [{ name: `Against ${figure(aim)} h`, n: true, from: 'm' as const, under: false as const, by: (d: (typeof list)[number]) => d.n! - aim, cell: (d: (typeof list)[number]) => (d.n! === aim ? 'Reached' : `${figure(Math.abs(d.n! - aim))} h ${d.n! > aim ? 'more' : 'less'}`) }] : []),
                ...(well ? [{ name: well.name, n: true, by: (d: (typeof list)[number]) => entryOn(db, well.id, d.day)?.n, cell: (d: (typeof list)[number]) => <Change name={`${well.name}, ${dayWords(d.day)}`} value={entryOn(db, well.id, d.day)?.n?.toString() ?? ''} shown={valueWords({ ...well, unit: undefined }, { n: entryOn(db, well.id, d.day)?.n })} of={Array.from({ length: (well.max ?? 10) - (well.min ?? 1) + 1 }, (_, i) => String((well.min ?? 1) + i))} save={(v) => act(H().entry(well.id, d.day, Number(v) || null))} /> }] : []),
              ]}
              menu={(d) => [{ label: 'Take it out', icon: 'close', disabled: !canEdit, run: () => void act(H().entry(hours.id, d.day, null), `${dayWords(d.day)} is taken out.`, () => H().entry(hours.id, d.day, d.n)) }]}
            />
          </Part>
        )}
      </div>
    </HealthSheet>
  );
}
