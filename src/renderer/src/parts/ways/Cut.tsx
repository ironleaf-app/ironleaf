// A plan cut down: how much less, then what could go for it, ticked by the person, each with its reason. What comes of it is
// a try in pencil; the plan itself is untouched until that is kept.

import { useMemo, useState } from 'react';
import { howLong } from '../../../../shared/day-hours';
import { dateOf, isIsoDay } from '../../../../shared/hub';
import { fullDay, inWords, quote, shortDay } from '../../../../shared/noticed/say';
import { byHours, comesTo, drawIn, enough, halfOf, latest, shareFor, type CutPlan, type CutStep, type How } from '../../../../shared/project-ways/cut';
import { readDay } from '../../../../shared/timeline';
import { plural } from '../../../../shared/words';
import { WithAi } from '../../desk/kit/doors';
import { Btn, Field, PickOne, Row, Rows, Slip, Tick } from '../../desk/kit/parts';
import { Fold } from '../../desk/sheets/projects/edit';
import { askedToStop } from '../../lib/errors';
import { showError, toast, useApp } from '../../state/store';
import type { SlipOf } from '../noticed/slips';
import { changesFor, pencilIn } from './pencil';

const SHARES = { quarter: 0.25, third: 1 / 3, half: 0.5 };
type Less = keyof typeof SHARES | 'day';
const NAMES: Record<Exclude<How, 'stay'>, string> = { nobody: 'What nobody would miss', drop: 'What could go', smaller: 'What could be done smaller' };
/** The nearest plain part of a whole. */
const partWords = (n: number): string => ([[0.1, 'a tenth'], [0.2, 'a fifth'], [0.25, 'a quarter'], [1 / 3, 'a third'], [0.4, 'two fifths'], [0.5, 'half'], [0.6, 'three fifths'], [2 / 3, 'two thirds'], [0.75, 'three quarters'], [1, 'all of it']] as const).reduce((a, b) => (Math.abs(b[0] - n) < Math.abs(a[0] - n) ? b : a))[1];

export function CutSlip({ with: given, onClose }: SlipOf) {
  const c = given as CutPlan;
  const canEdit = useApp((s) => s.canEdit);
  const [less, setLess] = useState<Less>('third');
  const [day, setDay] = useState('');
  const [dates, setDates] = useState(true);
  const [ai, setAi] = useState<ReadonlyMap<string, { how: How; why: string }>>(new Map());
  const [asking, setAsking] = useState(false);
  /** Ticks the person has changed, over the ones it begins with. */
  const [turned, setTurned] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);

  const steps = useMemo(() => {
    const order: How[] = ['nobody', 'drop', 'smaller', 'stay'];
    return c.steps.map((s) => ({ ...s, ...ai.get(s.key) })).toSorted((a, b) => order.indexOf(a.how) - order.indexOf(b.how));
  }, [c, ai]);
  const sooner = less === 'day' && c.end && isIsoDay(day) && day > c.today && day < c.end ? day : '';
  const want = less === 'day' ? (sooner ? shareFor(c.today, c.end!, sooner) : 0) : SHARES[less];
  const first = useMemo(() => enough(steps, want), [steps, want]);
  const isOn = (s: CutStep) => first.has(s.key) !== turned.has(s.key);
  const on = new Set(steps.filter(isOn).map((s) => s.key));
  const { all, less: gone, share } = comesTo(steps, on);
  const hours = byHours(steps);
  const turn = (s: CutStep) => setTurned((t) => { const n = new Set(t); if (!n.delete(s.key)) n.add(s.key); return n; });
  const begin = (to: Less) => { setLess(to); setTurned(new Set()); };

  const ask = async () => {
    if (asking) return void window.nv.ways.stop();
    setAsking(true);
    try {
      const got = await window.nv.ways.cut(c, want ? `about ${partWords(want)}` : 'about a third');
      if (!got.length) return toast('The AI had nothing to add that holds up against the plan.');
      setAi(new Map(got.map(({ key, how, why }) => [key, { how, why }])));
      setTurned(new Set());
    } catch (e) {
      if (!askedToStop(e)) showError(e);
    } finally {
      setAsking(false);
    }
  };
  const make = async () => {
    setBusy(true);
    const name = sooner ? `Done by ${fullDay(sooner, c.today)}` : `About ${partWords(share)} less`;
    const done = await pencilIn(c.path, name, (plan) => {
      const cut = changesFor(plan, steps.filter((s) => on.has(s.key)).map((s) => (s.how === 'smaller' && s.long ? { what: s.words, minutes: halfOf(s.long) } : { what: s.words, drop: true as const })));
      return sooner ? drawIn(plan, cut, readDay(c.end!)!, readDay(sooner)!, dates) : cut;
    });
    if (done) onClose(); else setBusy(false);
  };

  const row = (s: CutStep) => {
    const small = s.how === 'smaller' && !!s.long;
    return (
      <Row
        key={s.key}
        tick={<Tick on={on.has(s.key)} name={`${on.has(s.key) ? 'Leave as it is' : small ? 'Do smaller' : 'Take out'}: ${s.words}`} onChange={() => turn(s)} />}
        name={s.words}
        facts={<>{s.why && <span className={ai.has(s.key) ? 'x-ways-fitted' : undefined}>{s.why}</span>}{s.who && <span>{s.who} has it</span>}{s.day && <span>{s.day < c.today ? 'Was for' : 'For'} {shortDay(s.day, c.today)}</span>}</>}
        aside={s.long ? (small ? <>{howLong(s.long)}, or {howLong(halfOf(s.long))}</> : howLong(s.long)) : undefined}
      />
    );
  };
  const of = (how: How) => steps.filter((s) => s.how === how);
  const stay = of('stay');
  const short = want > 0 && share < want - 0.03;
  return (
    <Slip wide name="Cut it down" onClose={onClose}>
      <div className="d-slip-in">
        <h2>Cut down {quote(c.name, 80)}</h2>
        <p className="d-slip-say">What could go when there is less time than it needs. It is laid over the plan in pencil, so nothing is taken out until you keep it.</p>
        <div className="x-ways-bar">
          <PickOne name="How much less" value={less} onChange={begin} of={[{ id: 'quarter', label: 'A quarter less' }, { id: 'third', label: 'A third less' }, { id: 'half', label: 'Half' }, ...(c.end && latest(c.end) > c.today ? [{ id: 'day' as const, label: 'Done sooner' }] : [])]} />
          <span className="d-gap" />
          <WithAi><Btn kind="quiet" title="The AI reads these steps and says what it would leave out, and why" onClick={() => void ask()}>{asking ? 'Stop' : 'Ask the AI which'}</Btn></WithAi>
        </div>
        {less === 'day' && (
          <div className="x-ways-set">
            <Field name="Which day has it to be done by?" help={sooner ? `${dateOf(sooner).toLocaleDateString('en-AU', { weekday: 'long' })}. That is ${partWords(want)} less time than now, so the days that are left are drawn in.` : `It ends on ${fullDay(c.end!, c.today)} now.`}>
              <input className="d-box" type="date" value={day} min={c.today} max={latest(c.end!)} onChange={(e) => (setDay(e.target.value), setTurned(new Set()))} />
            </Field>
            <label className="x-ways-same"><Tick on={dates} name="Key dates move too" onChange={setDates} /><span>Key dates move too</span></label>
          </div>
        )}
        {(['nobody', 'drop', 'smaller'] as const).map((how) => of(how).length > 0 && (
          <section key={how}>
            <header className="x-ways-head"><h3 className="d-sub">{NAMES[how]}</h3><span className="d-count">{of(how).length}</span></header>
            {how === 'drop' && <p className="x-cut-why">Nothing waits for {of(how).length === 1 ? 'it' : 'these'}, and no {c.doneWhen ? 'key date, decision or “done when”' : 'key date or decision'} speaks of {of(how).length === 1 ? 'it' : 'them'}.</p>}
            <Rows name={NAMES[how]}>{of(how).map(row)}</Rows>
          </section>
        ))}
        {stay.length > 0 && <Fold name="What stays, and why" n={stay.length}><Rows name="What stays, and why">{stay.map(row)}</Rows></Fold>}
        {c.others > 0 && <p className="x-cut-why">{plural(c.others, 'more step is', 'more steps are')} written in its other notes, and changed there.</p>}
        <div className="d-slip-acts">
          <p className="x-cut-sum" role="status">
            {on.size ? <><b>About {partWords(share)} less.</b> {hours ? `${howLong(gone)} of ${howLong(all)}, by how long the steps say they take` : `${plural(on.size, 'step')} of ${inWords(steps.length)}`}{short ? '. By what is written, the rest is needed.' : '.'}</> : 'Nothing ticked yet.'}
          </p>
          <Btn kind="quiet" onClick={onClose}>Close</Btn>
          <Btn kind="main" disabled={!canEdit || busy || (!on.size && !sooner)} onClick={() => void make()}>Try it in pencil</Btn>
        </div>
      </div>
    </Slip>
  );
}
