// Sleep, body, habits, and any figure over time.

import { useState } from 'react';
import { addDays, bodyEstimates, dayWords, entryOn, ESTIMATE_WORDS, measureStreak, seriesOf, summarise, todayIso, valueWords, type Measure } from '../../../../../../shared/health';
import { prompt } from '../../../../components/Dialogs';
import { useApp } from '../../../../state/store';
import { Facts } from '../../../kit/pack';
import { Btn, None, Part, Pick, Tool } from '../../../kit/parts';
import { cap } from '../../today/Line';
import { many } from '../../today/say';
import { dayLong, dayShort, DayStep, whenSaid } from '../self/days';
import { Ledger } from '../self/Ledger';
import { Cell, numberIn, Put, PutOne } from '../self/Put';
import { Asks } from './Answer';
import { Chart } from './Chart';
import { HealthSheet, NOT_ADVICE, type HealthProps } from './Sheet';
import { H, type Act } from './useHealth';

const tenth = (n = 0) => Math.round(n * 10) / 10;
const change = (n: number | undefined, unit = '') => (n === undefined ? '' : !n ? 'No change' : `${Math.abs(n)}${unit && ` ${unit}`} ${n > 0 ? 'more' : 'less'}`);
const Target = ({ m, act }: { m: Measure; act: Act }) => <Put name={`What you are after: ${m.name}`} kind="number" add="Set one" value={m.target?.toString() ?? ''} shown={valueWords(m, { n: m.target })} onSave={(v) => void act(H().put('measures', { ...m, target: numberIn(v) ?? null }))} />;

export function SleepPage(p: HealthProps) {
  const { db, act } = p;
  const today = todayIso();
  const [day, setDay] = useState(today);
  const asks = db.measures.filter((m) => m.group === 'sleep' && !m.archived);
  const hours = asks.find((m) => m.id === 'sleep') ?? asks.find((m) => m.kind === 'number');
  const from = addDays(today, -29);
  const points = hours ? seriesOf(db, hours.id, from, today) : [];
  const sum = summarise(points, 'up');
  const night = hours && entryOn(db, hours.id, today);
  return (
    <HealthSheet tab={p.tab} here="sleep" lede={[night ? `${valueWords(hours, night)} last night.` : 'Last night isn’t written down yet.', sum.count > 1 && `The last ${many(sum.count)} nights come to ${tenth(sum.average)} h on average.`].filter(Boolean).join(' ')}>
      <div className="d-spread ps-two">
        <Part name={day === today ? 'Last night' : `The night before ${dayLong(day, today)}`} acts={<DayStep day={day} onDay={setDay} />}>
          {asks.length ? <Asks name="The night" of={asks} day={day} db={db} act={act} /> : <p className="d-said">Nothing about sleep is kept. Add something to keep under Settings, in the menu.</p>}
          <div className="ps-over">
            <Facts of={[['What you are after', <Put name="Hours a night you are after" kind="number" add="Set one" value={db.targets.sleep?.toString() ?? ''} shown={`${db.targets.sleep} h`} onSave={(v) => void act(H().settings({ targets: { sleep: numberIn(v) } }))} />]]} />
          </div>
        </Part>
        {hours && <Part name="The last 30 days"><Chart name="Hours slept" points={points} from={from} to={today} target={db.targets.sleep} unit="h" /></Part>}
      </div>
    </HealthSheet>
  );
}

export function BodyPage(p: HealthProps) {
  const { db, act } = p;
  const today = todayIso();
  const [day, setDay] = useState(today);
  const kept = db.measures.filter((m) => m.group === 'body' && !m.archived);
  const [chosen, setChosen] = useState('');
  const m = kept.find((x) => x.id === chosen) ?? kept.find((x) => seriesOf(db, x.id).length) ?? kept[0];
  const from = addDays(today, -180);
  const points = m ? seriesOf(db, m.id, from, today) : [];
  const sum = summarise(points, m?.better);
  const guess = bodyEstimates(db);
  return (
    <HealthSheet tab={p.tab} here="body" lede={m && sum.latest ? `${m.name} was ${valueWords(m, { n: sum.latest.n })} ${whenSaid(sum.latest.day, today)}${sum.change ? `, ${change(sum.change, m.unit)} than on ${dayShort(sum.first!.day, today)}` : ''}.` : 'Nothing is measured yet.'}>
      <div className="d-spread ps-two">
        <Part name={day === today ? 'Measured today' : `Measured ${dayLong(day, today)}`} acts={<DayStep day={day} onDay={setDay} />}>
          <Asks last name="Measurements" of={kept} day={day} db={db} act={act} />
        </Part>
        {m && (
          <Part name="The last six months" acts={<Pick name="Which measurement" menu={() => kept.map((x) => ({ label: x.name, checked: x.id === m.id, run: () => setChosen(x.id) }))}>{m.name}</Pick>}>
            <Chart name={m.name} points={points} from={points[0]?.day ?? from} to={today} target={m.target} unit={m.unit} />
            <Facts
              of={[
                sum.count > 1 && ['Seven days, on average', valueWords(m, { n: sum.recent })],
                !!sum.perWeek && ['A week, about', change(sum.perWeek, m.unit)],
                ['What you are after', <Target m={m} act={act} />],
              ]}
            />
          </Part>
        )}
      </div>
      <Part name="Worked out from these">
        {guess.estimates.length > 0 && (
          <div className="d-table-box">
            <table className="d-table ps-table">
              <thead><tr><th>Estimate</th><th data-n>About</th><th>How</th><th>From</th></tr></thead>
              <tbody>{guess.estimates.map((e) => <tr key={e.id}><td>{e.label}</td><td data-n>{e.value}{e.unit && (e.unit === '%' ? '%' : ` ${e.unit}`)}</td><td>{e.method}</td><td>{e.inputs.join(', ')}</td></tr>)}</tbody>
            </table>
          </div>
        )}
        {guess.missing.length > 0 && <p className="d-said ps-over">To work out more, Ironleaf needs {guess.missing.join(', and ')}.</p>}
        <p className="d-said ps-under">{ESTIMATE_WORDS}</p>
      </Part>
      <Part name="Profile">
        <Facts
          of={[
            ['Height', <Put name="Height in centimetres" kind="number" value={db.profile.height?.toString() ?? ''} shown={`${db.profile.height} cm`} onSave={(v) => numberIn(v) && void act(H().settings({ profile: { height: numberIn(v) } }))} />],
            ['Body fat formula', <PutOne name="Body fat formula" value={db.profile.sex ?? ''} of={[{ id: 'female', label: 'Female: waist, hips and neck' }, { id: 'male', label: 'Male: waist and neck' }]} onSave={(sex) => void act(H().settings({ profile: { sex: sex as 'female' | 'male' } }))} />],
          ]}
        />
      </Part>
      <p className="d-said ps-foot">{NOT_ADVICE}</p>
    </HealthSheet>
  );
}

/** Adds something to keep, or brings back one of the same name that was put away. */
export async function keep(db: HealthProps['db'], act: Act, name: string, rest: Record<string, unknown>): Promise<boolean> {
  const same = db.measures.find((x) => x.name.trim().toLowerCase() === name.toLowerCase());
  if (same) return act(H().put('measures', { ...same, archived: false }), same.archived ? `${same.name} is back, with its days.` : `${same.name} is already kept.`);
  return act(H().put('measures', { name, ...rest }), `${name} is kept from today.`);
}
export const askIn = (db: HealthProps['db'], act: Act, m: Measure, on: boolean) => void act(H().settings({ checkin: { ...db.checkin, measures: on ? [...db.checkin.measures, m.id] : db.checkin.measures.filter((x) => x !== m.id) } }));
export const putAway = (act: Act, m: Measure) => void act(H().put('measures', { ...m, archived: true }), `${m.name} is put away. Its days are kept.`, () => H().put('measures', { ...m, archived: false }));

export function HabitsPage(p: HealthProps) {
  const { db, act } = p;
  const canEdit = useApp((s) => s.canEdit);
  const today = todayIso();
  const habits = db.measures.filter((m) => m.kind === 'yesno' && !m.archived).map((m) => ({ m, run: measureStreak(db, m.id, today) }));
  const done = habits.filter((h) => h.run.today).length;
  const best = habits.toSorted((a, b) => b.run.current - a.run.current)[0];
  const add = async () => {
    const name = (await prompt('A new habit', { message: 'Something you do, or don’t do, each day.', placeholder: 'Stretch', ok: 'Add it' }))?.trim();
    if (name) void keep(db, act, name, { kind: 'yesno', group: 'habit', better: 'up' });
  };
  const says = !habits.length ? 'Any yes or no you want to keep each day.' : `${done === habits.length ? 'All done today.' : done ? `${cap(many(done))} of ${many(habits.length)} done today.` : 'Nothing is ticked yet today.'}${best.run.current > 1 ? ` ${best.m.name} has been kept ${many(best.run.current)} days in a row.` : ''}`;
  return (
    <HealthSheet tab={p.tab} here="habits" lede={says} acts={<Btn kind="main" disabled={!canEdit} onClick={() => void add()}>Add a habit</Btn>}>
      {habits.length ? (
        <>
          <Ledger
            name="Habit"
            days={habits[0].run.days.map((d) => d.day)}
            rows={habits.map(({ m, run }) => ({
              key: m.id,
              called: m.name,
              name: <Put name="The habit" value={m.name} onSave={(name) => name && void act(H().put('measures', { ...m, name }))} />,
              say: [run.best > run.current && `Best ${run.best}`, run.next && `${run.next.left} more to reach ${run.next.at}`].filter(Boolean).join(', '),
              days: run.days.map((d) => d.yes),
              run: run.current,
              // Not answered, then done, then not done, then nothing again.
              onDay: (day, was) => void act(H().entry(m.id, day, was === null ? true : was ? false : null)),
              menu: () => [
                { label: db.checkin.measures.includes(m.id) ? 'Leave it out of the daily questions' : 'Ask it in the daily questions', icon: 'check', disabled: !canEdit, run: () => askIn(db, act, m, !db.checkin.measures.includes(m.id)) },
                { separator: true },
                { label: 'Put it away', icon: 'folder', disabled: !canEdit, run: () => putAway(act, m) },
              ],
            }))}
          />
          <p className="d-said ps-under">Press a day once for done, again for not done, again for nothing said. Today only breaks a run once it has passed.</p>
        </>
      ) : (
        <None title="No habits yet">Add one and tick it here. Today says which are left.</None>
      )}
    </HealthSheet>
  );
}

const SPANS = [{ id: '7', label: '7 days' }, { id: '30', label: '30 days' }, { id: '90', label: '90 days' }, { id: '365', label: 'A year' }];

export function TrendsPage(p: HealthProps) {
  const { db, act } = p;
  const canEdit = useApp((s) => s.canEdit);
  const today = todayIso();
  const kept = db.measures.filter((m) => !m.archived && (m.kind === 'number' || m.kind === 'scale'));
  const [chosen, setChosen] = useState('');
  const [span, setSpan] = useState('30');
  const [all, setAll] = useState(false);
  const m = kept.find((x) => x.id === chosen) ?? kept.find((x) => seriesOf(db, x.id).length) ?? kept[0];
  const from = addDays(today, 1 - Number(span));
  const sum = m && summarise(seriesOf(db, m.id, from, today), m.better);
  const rows = m ? db.entries.filter((e) => e.measure === m.id && e.day >= from).sort((a, b) => b.day.localeCompare(a.day)) : [];
  const says = !m ? 'Nothing with figures is kept yet.' : !sum?.count ? `${m.name} has nothing written down for these days.` : `${m.name} is ${valueWords(m, { n: sum.latest!.n })}, ${tenth(sum.average)} on average, between ${sum.min} and ${sum.max}.${sum.change ? ` That is ${change(sum.change, m.kind === 'scale' ? '' : m.unit)} than on ${dayShort(sum.first!.day, today)}.` : ''}`;
  return (
    <HealthSheet tab={p.tab} here="trends" lede={says}>
      {m && (
        <div className="d-spread ps-two" data-lead>
          <Part
            name={m.name}
            acts={
              <>
                <Pick name="Which figure" menu={() => kept.map((x) => ({ label: x.name, hint: String(db.entries.filter((e) => e.measure === x.id).length || ''), checked: x.id === m.id, run: () => setChosen(x.id) }))}>Another figure</Pick>
                <Pick name="Over how long" menu={() => SPANS.map((x) => ({ label: x.label, checked: x.id === span, run: () => setSpan(x.id) }))}>{SPANS.find((x) => x.id === span)!.label}</Pick>
              </>
            }
          >
            <Chart tall name={m.name} points={seriesOf(db, m.id, from, today)} from={from} to={today} target={m.target ?? m.daily ?? (m.id === 'sleep' ? db.targets.sleep : undefined)} unit={m.kind === 'scale' ? '' : m.unit} />
          </Part>
          {rows.length > 0 && (
            <Part name="Day by day" count={rows.length}>
              <div className="d-table-box">
                <table className="d-table ps-table">
                  <tbody>
                    {rows.slice(0, all ? undefined : 12).map((e) => (
                      <tr key={e.id}>
                        <td>{dayWords(e.day)}<small>{e.text && e.text !== String(e.n) ? e.text : e.by === 'imported' ? 'From a log note' : e.by && e.by !== 'you' ? `Logged by ${e.by}` : ''}</small></td>
                        <td data-n><Cell number name={`${m.name}, ${dayWords(e.day)}`} value={e.n === undefined ? '' : String(Math.round(e.n * 100) / 100)} onSave={(v) => void act(H().entry(m.id, e.day, v || null))} /></td>
                        <td><Tool icon="close" name={`Take out ${dayWords(e.day)}`} disabled={!canEdit} onClick={() => void act(H().entry(m.id, e.day, null), `${dayWords(e.day)} is taken out.`, () => H().entry(m.id, e.day, e.text ?? e.n ?? null))} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!all && rows.length > 12 && <Btn kind="quiet" className="d-rows-more" onClick={() => setAll(true)}>All {rows.length}</Btn>}
            </Part>
          )}
        </div>
      )}
    </HealthSheet>
  );
}
