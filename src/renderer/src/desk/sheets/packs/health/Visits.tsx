// Appointments: what is coming up, what was, and a visit's own page with what was said and its results, kept as the
// sheet gives them.

import { useState } from 'react';
import { daysBetween, newId, pastBooked, timeWords, todayIso, upcoming, type Appointment, type HealthResult } from '../../../../../../shared/health';
import { readTime } from '../../../../../../shared/family';
import { plural } from '../../../../../../shared/words';
import type { MenuItem } from '../../../../components/Menu';
import { openModule } from '../../../../state/modules';
import { useApp } from '../../../../state/store';
import { openRecordForm, valueWords } from '../../../../views/modules/RecordForm';
import { Facts, LIST_KEYS, Numbers } from '../../../kit/pack';
import { Btn, None, Part, Row, Tool } from '../../../kit/parts';
import { DayLine } from '../dayline';
import { cap } from '../../today/Line';
import { many } from '../../today/say';
import { Ledger } from '../ledger';
import { Change } from '../pw/parts';
import { dayLong, whenSaid } from '../self/days';
import { Cell, NewLine, Put, PutOne } from '../self/Put';
import { HealthSheet, NOT_ADVICE, type HealthProps } from './Sheet';
import { H, type Act } from './useHealth';

const REMIND = [{ id: '0', label: 'On the day' }, { id: '1', label: 'The day before' }, { id: '2', label: 'Two days before' }, { id: '7', label: 'A week before' }];
const SAYS = [{ id: '', label: 'Nothing' }, { id: 'normal', label: 'In range' }, { id: 'high', label: 'High' }, { id: 'low', label: 'Low' }];

const openVisit = (id: string) => openModule('health', `visit:${id}`);
export const visitWhen = (a: Appointment) => `${whenSaid(a.day)}${a.time ? ` at ${timeWords(a.time)}` : ''}`;
const change = (act: Act, a: Appointment, next: Record<string, unknown>, said?: string) => act(H().put('appointments', { ...a, ...next }), said, said ? () => H().put('appointments', { ...a }) : undefined);

export function bookVisit(act: Act): void {
  openRecordForm({
    title: 'Book a visit',
    icon: 'calendar',
    line: 'Ironleaf reminds you before it: a notice on this PC, and a line on Today.',
    ok: 'Book it in',
    fields: [
      { key: 'who', label: 'With', kind: 'text', required: true, placeholder: 'GP, dentist, physio' },
      { key: 'why', label: 'For', kind: 'text', placeholder: 'Check-up, blood test results' },
      { key: 'day', label: 'Day', kind: 'date', required: true, value: todayIso() },
      { key: 'time', label: 'Time', kind: 'text', placeholder: '9:30 am' },
      { key: 'where', label: 'Where', kind: 'text', placeholder: 'The clinic’s name or address' },
      { key: 'remind', label: 'Remind me', kind: 'choice', options: REMIND.map((r) => r.id), optionLabels: Object.fromEntries(REMIND.map((r) => [r.id, r.label])), value: '1' },
    ],
    submit: async (v) => {
      const time = readTime(valueWords(v, 'time'));
      if (valueWords(v, 'time') && !time) throw new Error('Give the time like 9:30 am.');
      const id = newId();
      const who = valueWords(v, 'who');
      const day = valueWords(v, 'day');
      const kept = H().put('appointments', { id, who, day, time, why: valueWords(v, 'why'), where: valueWords(v, 'where'), remind: Number(valueWords(v, 'remind')), status: 'booked', results: [] });
      await kept;
      void act(kept, `${who} is booked for ${dayLong(day)}.`, () => H().remove('appointments', id));
    },
  });
}

/** Visits whose day has gone by: did each happen? */
export function Happened({ db, act }: Pick<HealthProps, 'db' | 'act'>) {
  const canEdit = useApp((s) => s.canEdit);
  const past = pastBooked(db);
  if (!past.length) return null;
  return (
    <Part name={past.length === 1 ? 'Did this happen?' : 'Did these happen?'}>
      <ul className="ps-asks">
        {past.map((a) => (
          <li key={a.id}>
            <span>
              {a.who}
              <small>{[a.why, dayLong(a.day)].filter(Boolean).join(', ')}</small>
            </span>
            <span className="ps-says" role="group" aria-label={a.who}>
              <button type="button" disabled={!canEdit} onClick={() => void change(act, a, { status: 'done' }, 'Kept as done. Its results can go in when you have them.').then((ok) => ok && openVisit(a.id))}>Yes</button>
              <button type="button" disabled={!canEdit} onClick={() => void change(act, a, { status: 'cancelled' }, 'Kept as one that didn’t happen.')}>No</button>
            </span>
          </li>
        ))}
      </ul>
    </Part>
  );
}

export const VisitRow = ({ a, act }: { a: Appointment; act: Act }) => (
  <Row
    name={a.who}
    say={a.why}
    facts={[a.where, a.results.length > 0 && `${a.results.length} ${a.results.length === 1 ? 'result' : 'results'}`].filter(Boolean).map((f) => <span key={String(f)}>{f}</span>)}
    aside={cap(visitWhen(a))}
    onOpen={() => openVisit(a.id)}
    menu={() => visitMenu(act, a)}
  />
);
const visitMenu = (act: Act, a: Appointment): MenuItem[] => [
  ...(a.status !== 'done' ? [{ label: 'It’s done', icon: 'check' as const, run: () => void change(act, a, { status: 'done' }, 'Kept as done.') }] : []),
  ...(a.status !== 'cancelled' ? [{ label: a.status === 'done' ? 'It didn’t happen' : 'It’s off', icon: 'close' as const, run: () => void change(act, a, { status: 'cancelled' }, 'Kept as one that didn’t happen.') }] : []),
  ...(a.status === 'cancelled' ? [{ label: 'It’s on again', icon: 'calendar' as const, run: () => void change(act, a, { status: 'booked' }, 'It is on again.') }] : []),
  { separator: true },
  { label: 'Delete', icon: 'trash', danger: true, run: () => remove(act, a) },
];

const remove = (act: Act, a: Appointment) => void act(H().remove('appointments', a.id), `${a.who} is deleted.`, () => H().put('appointments', { ...a }));

/** Visits in columns, each with its day and time changed where they stand. */
function Visits({ of, act, name }: { of: readonly Appointment[]; act: Act; name: string }) {
  const set = (a: Appointment, next: Record<string, unknown>, said?: string) => change(act, a, next, said);
  return (
    <Ledger
      name={name}
      first="With"
      of={of}
      id={(a) => a.id}
      title={(a) => a.who}
      open={(a) => openVisit(a.id)}
      menu={(a) => visitMenu(act, a)}
      say={(a) => a.results.length > 0 && plural(a.results.length, 'result')}
      short
      late={(a) => a.status === 'booked' && a.day < todayIso()}
      cols={[
        { name: 'For', from: 'm', by: (a) => a.why, cell: (a) => <Change name="For" value={a.why ?? ''} none="Say what for" save={(why) => set(a, { why })} /> },
        { name: 'Where', from: 'l', by: (a) => a.where, cell: (a) => <Change name="Where" value={a.where ?? ''} none="Add where" save={(where) => set(a, { where })} /> },
        { name: 'Time', n: true, from: 'm', by: (a) => a.time, cell: (a) => timeWords(a.time) },
        { name: 'Day', n: true, by: (a) => a.day, cell: (a) => <Change name="Day" kind="date" value={a.day} shown={cap(whenSaid(a.day))} save={(day) => (day ? set(a, { day }) : Promise.resolve(false))} /> },
      ]}
    />
  );
}

export function VisitsPage(p: HealthProps) {
  const { db, act } = p;
  const canEdit = useApp((s) => s.canEdit);
  const today = todayIso();
  const [which, setWhich] = useState<'soon' | 'been' | ''>('');
  const soon = upcoming(db, today, 3650);
  const been = db.appointments.filter((a) => a.status === 'done').sort((a, b) => b.day.localeCompare(a.day));
  const off = db.appointments.filter((a) => a.status === 'cancelled').sort((a, b) => b.day.localeCompare(a.day));
  const numbers = [
    soon.length > 0 && { id: 'soon', n: soon.length, label: 'coming up' },
    been.length > 0 && { id: 'been', n: been.length, label: 'been' },
    been.length > 0 && { id: 'results', n: been.reduce((n, a) => n + a.results.length, 0), label: 'results kept' },
  ];
  const show = (part: 'soon' | 'been') => !which || which === part;
  return (
    <HealthSheet
      tab={p.tab}
      here="appointments"
      lede={soon.length ? `${soon[0].who} is next, ${visitWhen(soon[0])}.` : 'Nothing is booked.'}
      acts={<Btn kind="main" disabled={!canEdit} onClick={() => bookVisit(act)}>Book a visit</Btn>}
      keys={db.appointments.length > 1 ? LIST_KEYS : undefined}
      top={
        db.appointments.length > 1 && (
          <>
            <Numbers name="Visits in numbers" of={numbers} value={which || undefined} onChange={(id) => { const to = id === 'soon' ? 'soon' : 'been'; setWhich(which === to ? '' : to); }} />
            {soon.length > 1 && show('soon') && <DayLine name="Visits coming up" of={soon.slice(0, 10).map((a, i) => ({ id: a.id, iso: a.day, name: a.who, is: i ? 'end' : 'next' }))} today={today} onOpen={openVisit} onMove={canEdit ? (id, day) => { const a = soon.find((x) => x.id === id)!; void change(act, a, { day }, `${a.who} is moved to ${dayLong(day)}.`); } : undefined} />}
          </>
        )
      }
    >
      <Happened db={db} act={act} />
      {soon.length > 0 && show('soon') && <Part name="Coming up" count={soon.length}><Visits name="Visits coming up" of={soon} act={act} /></Part>}
      {been.length > 0 && show('been') && <Part name="Been" count={been.length}><Visits name="Visits been to" of={been} act={act} /></Part>}
      {off.length > 0 && !which && <Part name="Didn’t happen" count={off.length}><Visits name="Visits that didn’t happen" of={off} act={act} /></Part>}
      {!db.appointments.length && <None title="Visits, and what they found">Book one and Ironleaf reminds you before it. Afterwards, its page keeps what was said and the results.</None>}
      <p className="d-said ps-foot">Results are kept as the sheet gives them. {NOT_ADVICE}</p>
    </HealthSheet>
  );
}

export function VisitPage({ a, ...p }: HealthProps & { a: Appointment }) {
  const { act } = p;
  const canEdit = useApp((s) => s.canEdit);
  const set = (next: Record<string, unknown>, said?: string) => void p.change('appointments', a, next, said);
  const results = (next: HealthResult[], said?: string) => set({ results: next }, said);
  const today = todayIso();
  const when = `${dayLong(a.day)}${a.time ? ` at ${timeWords(a.time)}` : ''}`;
  return (
    <HealthSheet
      tab={p.tab}
      record={{ title: <Put name="Who it is with" value={a.who} onSave={(who) => who && set({ who })} />, from: 'appointments' }}
      lede={a.status === 'cancelled' ? `It was booked for ${when}, and didn’t happen.` : a.day < today ? `${cap(when)}.${a.results.length ? ` ${cap(many(a.results.length))} ${a.results.length === 1 ? 'result' : 'results'} kept.` : ''}` : `${cap(when)}${daysBetween(today, a.day) <= 21 ? `, ${whenSaid(a.day)}` : ''}.`}
      acts={a.status === 'booked' && a.day <= today && <Btn kind="main" disabled={!canEdit} onClick={() => set({ status: 'done' })}>It happened</Btn>}
      menu={() => [{ label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => { remove(act, a); openModule('health', 'appointments'); } }]}
    >
      <Facts
        of={[
          ['For', <Put name="For" value={a.why ?? ''} onSave={(why) => set({ why })} />],
          ['Day', <Put name="Day" kind="date" value={a.day} shown={dayLong(a.day)} onSave={(day) => day && set({ day })} />],
          ['Time', <Put name="Time" kind="time" value={a.time ?? ''} shown={timeWords(a.time)} onSave={(time) => set({ time: time || null })} />],
          ['Where', <Put name="Where" value={a.where ?? ''} onSave={(where) => set({ where })} />],
          a.status === 'booked' && ['Remind me', <PutOne name="Remind me" value={String(a.remind ?? 1)} of={REMIND} onSave={(r) => set({ remind: Number(r) })} />],
          ['It is', <PutOne name="It is" value={a.status} of={[{ id: 'booked', label: 'Booked' }, { id: 'done', label: 'Done' }, { id: 'cancelled', label: 'Off' }]} onSave={(status) => set({ status })} />],
        ]}
      />
      <Part name="What was said">
        <p className="ps-words"><Put name="What was said" kind="long" add="Write what was said, and what to do next" value={a.notes ?? ''} onSave={(notes) => set({ notes: notes || null })} /></p>
      </Part>
      <Part name="Results" count={a.results.length || undefined}>
        <div className="d-table-box">
          <table className="d-table ps-table">
            <thead><tr><th>Result</th><th>Value</th><th>Unit</th><th>Range on the sheet</th><th>The sheet says</th><th aria-label="Take out" /></tr></thead>
            <tbody>
              {a.results.map((r) => {
                const put = (next: Partial<HealthResult>) => results(a.results.map((x) => (x.id === r.id ? { ...x, ...next } : x)));
                return (
                  <tr key={r.id}>
                    <td><Cell name="Result" value={r.name} onSave={(name) => name && put({ name })} /></td>
                    <td><Cell name="Value" value={r.value} onSave={(value) => value && put({ value })} /></td>
                    <td><Cell name="Unit" value={r.unit ?? ''} onSave={(unit) => put({ unit })} /></td>
                    <td><Cell name="Range on the sheet" value={r.range ?? ''} onSave={(range) => put({ range })} /></td>
                    <td><PutOne name="The sheet says" value={r.flag ?? ''} of={SAYS} onSave={(flag) => put({ flag: flag as HealthResult['flag'] })} /></td>
                    <td><Tool icon="close" name={`Take out ${r.name}`} disabled={!canEdit} onClick={() => results(a.results.filter((x) => x.id !== r.id), `${r.name} is taken out.`)} /></td>
                  </tr>
                );
              })}
              <NewLine
                cells={[{ key: 'name', name: 'A new result', hint: 'Add a result' }, { key: 'value', name: 'Its value' }, { key: 'unit', name: 'Its unit' }, { key: 'range', name: 'Its range' }]}
                after={<td colSpan={2} />}
                onAdd={(v) => {
                  if (!v.name || !v.value) return false;
                  results([...a.results, { id: newId(), name: v.name, value: v.value, unit: v.unit || undefined, range: v.range || undefined }]);
                  return true;
                }}
              />
            </tbody>
          </table>
        </div>
      </Part>
      <p className="d-said ps-foot">Results are kept as the sheet gives them. {NOT_ADVICE}</p>
    </HealthSheet>
  );
}
