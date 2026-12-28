// One thing's facts under its row, for changing them by typing: its days, who it is with, how long it is. And the lines
// that add something or lose days.

import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { readDay as readWords } from '../../../../shared/days';
import { isoOf } from '../../../../shared/hub';
import { minutesText, readMinutes } from '../../../../shared/task-plan';
import { isoDay, readDay } from '../../../../shared/timeline';
import { dayName, type Change, type Thing, type TrialChange } from '../../../../shared/trial';
import { Btn, Field, PickOne, Tick } from '../../desk/kit/parts';
import { toast } from '../../state/store';

/** A day as it is typed ("Mon 11 Jan", "next friday"): undefined when it can't be read, null when it was emptied. */
export function typedDay(words: string): number | null | undefined {
  if (!words.trim()) return null;
  const day = readWords(words);
  return day ? (readDay(isoOf(day)) ?? undefined) : undefined;
}
const cannot = () => toast('Ironleaf can’t read that as a day. Try 24 Jan.');

/** A box that takes its words when Enter is pressed or it is left, and has them back when they can't be used. */
function Typed({ name, value, list, onDone, place }: { name: string; value: string; list?: readonly string[]; onDone(words: string): boolean; place?: string }) {
  const [words, setWords] = useState(value);
  const [was, setWas] = useState(value);
  const id = useId();
  if (was !== value) (setWas(value), setWords(value));
  const done = () => void (words.trim() !== value && !onDone(words.trim()) && setWords(value));
  return (
    <Field name={name}>
      <input className="d-box" value={words} placeholder={place} list={list && id} spellCheck={false} onChange={(e) => setWords(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) (e.preventDefault(), done()); }} />
      {list && <datalist id={id}>{list.map((x) => <option key={x} value={x} />)}</datalist>}
    </Field>
  );
}

export function Facts({ thing, today, people, pencilled, onDays, onChange, onInk, onShut }: { thing: Thing; today: number; people: readonly string[]; pencilled: boolean; onDays(to: { start: number | null; day: number | null }): void; onChange(to: Change): void; onInk(): void; onShut(): void }) {
  const say = (d: number | null) => (d === null ? '' : dayName(d, today));
  const day = (words: string, set: (d: number | null) => void) => {
    const d = typedDay(words);
    if (d === undefined) return cannot(), false;
    set(d);
    return true;
  };
  return (
    <div className="x-trial-facts" onKeyDown={(e) => { if (e.key === 'Escape') (e.stopPropagation(), onShut()); }}>
      {thing.from ? (
        <p>This is written in {thing.from}. Change it there.</p>
      ) : (
        <>
          {thing.kind === 'task' && <Typed name="First day" value={say(thing.start)} place={say(thing.day)} onDone={(w) => day(w, (d) => onDays({ start: d, day: d !== null && (thing.day === null || d > thing.day) ? d : thing.day }))} />}
          <Typed name={thing.kind === 'task' ? 'Last day' : 'Day'} value={say(thing.day)} place="Mon 11 Jan" onDone={(w) => day(w, (d) => onDays({ start: d !== null && thing.start !== null && thing.start < d ? thing.start : null, day: d }))} />
          {thing.kind === 'task' && <Typed name="Who" value={thing.who} list={people} onDone={(who) => (onChange({ who }), true)} />}
          {thing.kind === 'task' && <Typed name="How long" value={thing.minutes ? minutesText(thing.minutes) : ''} place="6h" onDone={(w) => { const m = w ? readMinutes(w) : null; if (w && m === null) return toast('Write a length like 45m or 6h, up to 24h.'), false; onChange({ minutes: m }); return true; }} />}
          <span className="x-trial-facts-acts">
            {thing.kind !== 'due' && <Btn kind="quiet" onClick={() => onChange({ drop: true })}>Take it out</Btn>}
            {pencilled && <Btn kind="quiet" onClick={onInk}>Back to the real plan</Btn>}
          </span>
        </>
      )}
      <Btn kind="quiet" onClick={onShut}>Close</Btn>
    </div>
  );
}

/** Something taken out: the way to have it back. */
export const Gone = ({ what, onInk }: { what: string; onInk(): void }) => <div className="x-trial-facts"><p>‘{what}’ is taken out of this try.</p><Btn kind="quiet" onClick={onInk}>Put it back</Btn></div>;

function Form({ children, onSubmit, onShut, ok }: { children: ReactNode; onSubmit(): void; onShut(): void; ok: string }) {
  return (
    <form className="x-trial-facts x-trial-form" onSubmit={(e: FormEvent) => (e.preventDefault(), onSubmit())} onKeyDown={(e) => { if (e.key === 'Escape') (e.stopPropagation(), onShut()); }}>
      {children}
      <Btn kind="main" type="submit">{ok}</Btn>
      <Btn kind="quiet" onClick={onShut}>Close</Btn>
    </form>
  );
}

/** "Lose 5 days from Mon 11 Jan." */
export function Lose({ today, onLose, onShut }: { today: number; onLose(from: number, by: number, dates: boolean): void; onShut(): void }) {
  const [n, setN] = useState('7');
  const [from, setFrom] = useState(dayName(today, today));
  const [dates, setDates] = useState(true);
  const go = () => {
    const day = typedDay(from);
    const by = Number(n);
    if (!Number.isInteger(by) || !by || Math.abs(by) > 730) return void toast('How many days? A week is 7.');
    if (day === null || day === undefined) return cannot();
    onLose(day, by, dates);
  };
  return (
    <Form ok="Lose them" onSubmit={go} onShut={onShut}>
      <Field name="Lose this many days"><input className="d-box" inputMode="numeric" value={n} autoFocus onFocus={(e) => e.target.select()} onChange={(e) => setN(e.target.value)} /></Field>
      <Field name="From"><input className="d-box" value={from} spellCheck={false} onFocus={(e) => e.target.select()} onChange={(e) => setFrom(e.target.value)} /></Field>
      <label className="x-trial-tick"><Tick on={dates} name="Key dates move too" onChange={setDates} />Key dates move too</label>
    </Form>
  );
}

/** A task or a key date that is only in the pencil. */
export function Add({ people, onAdd, onShut }: { people: readonly string[]; onAdd(c: Extract<TrialChange, { kind: 'add' }>): void; onShut(): void }) {
  const [is, setIs] = useState<'task' | 'date'>('task');
  const [f, setF] = useState({ what: '', who: '', start: '', day: '' });
  const id = useId();
  const box = (k: keyof typeof f, more: Record<string, unknown> = {}) => <input className="d-box" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} {...more} />;
  const go = () => {
    const what = f.what.replace(/\s+/g, ' ').trim();
    const [start, day] = [typedDay(is === 'task' ? f.start : ''), typedDay(f.day || f.start)];
    if (!what) return void toast('Write what it is first.');
    if (start === undefined || day === undefined || (is === 'date' && day === null)) return cannot();
    const iso = (d: number | null) => (d === null ? null : isoDay(d));
    onAdd({ kind: 'add', key: `new:${Date.now().toString(36)}`, what, is, who: is === 'task' ? f.who.trim() : '', start: start !== null && day !== null && start < day ? iso(start) : null, day: iso(day), minutes: null });
    setF({ what: '', who: '', start: '', day: '' });
  };
  return (
    <Form ok="Add it" onSubmit={go} onShut={onShut}>
      <PickOne name="What to add" value={is} onChange={setIs} of={[{ id: 'task', label: 'A task' }, { id: 'date', label: 'A key date' }]} />
      <Field name="What">{box('what', { autoFocus: true })}</Field>
      {is === 'task' && <Field name="Who">{box('who', { list: id })}</Field>}
      {is === 'task' && <Field name="First day">{box('start', { placeholder: 'Mon 11 Jan' })}</Field>}
      <Field name={is === 'task' ? 'Last day' : 'Day'}>{box('day', { placeholder: 'Wed 13 Jan' })}</Field>
      <datalist id={id}>{people.map((x) => <option key={x} value={x} />)}</datalist>
    </Form>
  );
}
