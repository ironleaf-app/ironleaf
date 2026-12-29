// Then and now: the plan as it was first agreed beside the plan today, on the project's own page. What was added, what
// moved and what grew, the day each did, and the meeting that agreed to it. What works it out is src/shared/then-now.ts.

import { useState } from 'react';
import type { MenuItem } from '../../../components/Menu';
import { howLong } from '../../../../../shared/day-hours';
import { daysApart, midDay, plainDay } from '../../../../../shared/hub';
import type { Change, Plan, ThenNow as Of } from '../../../../../shared/then-now';
import { plural } from '../../../../../shared/words';
import * as A from '../../../state/actions';
import { useApp } from '../../../state/store';
import { dayShort } from '../../kit/figures';
import { Btn, Part, Pick, Row, Rows } from '../../kit/parts';
import { useReading } from '../../kit/reading';
import { listWords } from '../meeting/say';

/** What was found last for a project: its page opens with it. */
const last = new Map<string, Of | null>();
export function useThenNow(path: string, from: string | undefined): Of | null {
  const revision = useApp((s) => s.revision);
  const key = `${path} ${from ?? ''}`;
  const got = useReading(key, [revision], async () => { const of = (await window.nv.said.thenNow(path, from)) ?? null; last.set(key, of); return { of }; }, 700);
  return got ? got.of : last.get(key) ?? null;
}

const apart = (a: string, b: string): string => { const n = daysApart(a, b); return `${plural(Math.abs(n), 'day')} ${n > 0 ? 'later' : 'sooner'}`; };
/** A meeting and its day, which its name may have in it already. */
const metOn = (title: string, day: string): string => (title.includes(dayShort(day)) || title.includes(day) ? title : `${title}, ${dayShort(day)}`);
/** What happened to one, in words. */
function was(c: Change, today: string): string {
  const on = midDay(plainDay(c.day, today));
  if (c.is === 'added') return `Added ${on}`;
  if (c.is === 'out') return `Taken out ${on}`;
  if (c.is === 'grew') return `Was ${howLong(Number(c.was))}, now ${howLong(Number(c.now))}`;
  return `${dayShort(String(c.was))} to ${dayShort(String(c.now))}, ${apart(String(c.was), String(c.now))}`;
}
/** The whole of it in one sentence. */
export function changedWords(of: Of, whose = true): string {
  const n = (is: Change['is']) => of.changes.filter((c) => c.is === is && !c.end).length;
  const end = of.changes.find((c) => c.end);
  const said = [n('added') && `${plural(n('added'), 'step')} added`, n('out') && `${n('out')} taken out`, n('moved') && `${plural(n('moved'), 'date')} moved`, n('grew') && `${plural(n('grew'), 'step')} ${n('grew') === 1 ? 'takes' : 'take'} longer`].filter((x): x is string => !!x);
  const steps = said.length ? `${listWords(said)}.` : '';
  const none = of.changes.filter((c) => !c.by).length;
  const agreed = none === of.changes.length ? 'No meeting note says who agreed to any of it.' : none ? `No meeting note says who agreed to ${none} of the ${of.changes.length}.` : 'All of it was agreed in a meeting.';
  return [steps.charAt(0).toLocaleUpperCase('en-AU') + steps.slice(1), end && `The last day is ${apart(String(end.was), String(end.now))}.`, whose && agreed].filter(Boolean).join(' ');
}

const SHOWN = 6;
export function ThenNow({ of, today, onFrom }: { of: Of; today: string; onFrom(iso: string): void }) {
  const [all, setAll] = useState(false);
  const most = Math.max(of.then.steps, of.now.steps);
  const bar = (label: string, plan: Plan, more: number, is: 'then' | 'now') => (
    <li data-is={is}>
      <b>{label}</b>
      <span aria-hidden="true"><i style={{ flexGrow: of.kept }} />{more > 0 && <i data-more style={{ flexGrow: more }} />}{most > plan.steps && <i data-none style={{ flexGrow: most - plan.steps }} />}</span>
      <small>{plural(plan.steps, 'step')}{plan.due ? `, to ${dayShort(plan.due)}` : ''}</small>
    </li>
  );
  const shown = of.changes.slice(0, all ? undefined : SHOWN);
  return (
    <Part
      name="Then and now"
      acts={of.days.length > 1 && <Pick name="The day it is held against" menu={(): MenuItem[] => of.days.slice(0, 40).map((d, i) => ({ label: i ? plainDay(d, today) : `${plainDay(d, today)}, as first agreed`, checked: d === of.from, run: () => onFrom(d) }))}>Since {midDay(plainDay(of.from, today))}</Pick>}
    >
      <p className="pj-then-say">{changedWords(of)}</p>
      <ul className="pj-then" aria-label={`${plural(of.then.steps, 'step')} then, ${of.now.steps} now`}>
        {bar(dayShort(of.from), of.then, of.then.steps - of.kept, 'then')}
        {bar('Today', of.now, of.now.steps - of.kept, 'now')}
      </ul>
      <Rows name="What changed">
        {shown.map((c) => (
          <Row
            key={c.id}
            name={c.what}
            done={c.done}
            facts={<><span>{was(c, today)}</span>{c.by && <span>Agreed in {metOn(c.by.title, c.by.day)}</span>}</>}
            title={c.by ? `Open where it was agreed in ${c.by.title}` : undefined}
            onOpen={c.by ? (e) => A.openAtLine(c.by!.path, c.by!.line, A.whereOf(e)) : undefined}
          />
        ))}
      </Rows>
      {of.changes.length > SHOWN && <Btn kind="quiet" className="d-rows-more" onClick={() => setAll(!all)}>{all ? 'Fewer' : `All ${of.changes.length}`}</Btn>}
    </Part>
  );
}
