// What a try does, said and drawn: a line for each thing it changes, with its figure as it was and as it would be. Better
// and worse are told by a shape and a word; the colour only agrees with them.

import type { CSSProperties, ReactNode } from 'react';
import { plural } from '../../../../shared/words';
import { DAY_HOURS, daysOf, jobsOf, type Effects, type Job } from '../../../../shared/trial-effects';
import { findings, FULL_RULE, fullBy, type Finding, type Tone } from '../../../../shared/trial-say';
import { dayName, type TrialPlan } from '../../../../shared/trial';
import { spentOf } from '../../../../shared/trial-money';
import { isWeekend } from '../../../../shared/holidays';
import { Shape } from '../../desk/kit/figures';
import { Btn } from '../../desk/kit/parts';

const SHAPE = { better: 'ok', worse: 'bad', same: 'none' } as const;
const SAID: Record<Tone, string> = { better: 'Better', worse: 'Worse', same: 'The same' };

/** A figure as it was and as it would be. */
export const Figure = ({ f }: { f: Pick<Finding, 'was' | 'now'> }) => (
  <span className="x-trial-fig">
    {f.was !== undefined && <><s>{f.was}</s><i aria-hidden="true">→</i><span className="x-trial-hear"> becomes </span></>}
    <b>{f.now}</b>
  </span>
);
export const Better = ({ tone }: { tone: Tone }) => (tone === 'same' ? null : <span className="x-trial-tone" data-tone={tone}><Shape of={SHAPE[tone]} />{SAID[tone]}</span>);

/** What is spent of what there is: in ink as it is, in pencil what the try adds or gives back. */
function Purse({ ink, pencil }: { ink: TrialPlan; pencil: TrialPlan }) {
  const [was, now] = [spentOf(ink.money!), spentOf(pencil.money!)];
  const whole = Math.max(ink.money!.budget ?? 0, pencil.money!.budget ?? 0, was, now) || 1;
  const at = (n: number) => `${(n / whole) * 100}%`;
  return (
    <span className="x-trial-purse" aria-hidden="true">
      <i style={{ width: at(Math.min(was, now)) }} />
      <i data-pencil="" data-less={now < was || undefined} style={{ left: at(Math.min(was, now)), width: at(Math.abs(now - was)) }} />
      {now > (pencil.money!.budget ?? Infinity) && <i data-end="" style={{ left: at(pencil.money!.budget!) }} />}
    </span>
  );
}

/** One person's days around the full ones: a bar for the hours of each, with this plan's part in pencil. */
function Days({ person, full, jobs, today }: { person: string; full: readonly number[]; jobs: ReturnType<typeof daysOf>; today: number }) {
  const mine = jobs.get(person);
  if (!mine) return null;
  const from = Math.max(today, Math.min(...full) - 3);
  const days = Array.from({ length: Math.min(45, Math.max(12, Math.max(...full) - from + 4)) }, (_, i) => from + i);
  const top = Math.max(DAY_HOURS * 2, ...days.map((d) => mine.get(d)?.hours ?? 0));
  return (
    <>
      <span className="x-trial-days" aria-hidden="true" style={{ '--line': DAY_HOURS / top } as CSSProperties}>
        {days.map((d) => {
          const on = mine.get(d);
          const here = on ? on.jobs.filter((j) => !j.project).length / on.jobs.length : 0;
          return <i key={d} data-off={isWeekend(d) || undefined} data-full={(on && on.hours > DAY_HOURS) || undefined} title={on ? `${dayName(d, today)}: ${on.jobs.map((j) => j.what).join(', ')}` : dayName(d, today)}>{on && <><b style={{ height: `${(on.hours / top) * here * 100}%` }} /><u style={{ height: `${(on.hours / top) * (1 - here) * 100}%` }} /></>}</i>;
        })}
      </span>
      <span className="x-trial-days-ends" aria-hidden="true"><span>{dayName(from, today)}</span><span>{dayName(days.at(-1)!, today)}</span></span>
    </>
  );
}

/** The same figures in one line, for a sheet with no room to stand them beside the plan. */
export const InShort = ({ pencil, effects }: { pencil: TrialPlan; effects: Effects }) => (
  <dl className="x-trial-short">
    {findings(effects, pencil).filter((f) => f.id !== 'off').map((f) => <div key={f.id} data-tone={f.tone}><dt>{f.name}</dt><dd><Figure f={f} /><Better tone={f.tone} /></dd></div>)}
  </dl>
);

export function Does({ ink, pencil, effects, elsewhere, onWorkingDays, most = 9 }: { ink: TrialPlan; pencil: TrialPlan; effects: Effects; elsewhere: readonly Job[]; onWorkingDays?(): void; /** How many people's days are drawn. */ most?: number }) {
  const all = findings(effects, pencil);
  const full = fullBy(effects.full.now, pencil.today);
  const jobs = full.length ? daysOf([...jobsOf(pencil), ...elsewhere], pencil.today) : new Map<string, never>();
  const more: Partial<Record<Finding['id'], ReactNode>> = {
    money: pencil.money && effects.money && <Purse ink={ink} pencil={pencil} />,
    full: full.length > 0 && (
      <>
        {full.slice(0, most).map((f) => (
          <span key={f.person} className="x-trial-person">
            <Days person={f.person} full={f.days.map((d) => d.day)} jobs={jobs} today={pencil.today} />
            <span><b>{f.person}</b> {f.words}</span>
          </span>
        ))}
        {full.length > most && <span>And {plural(full.length - most, 'other person', 'other people')}.</span>}
        <small>{FULL_RULE}</small>
      </>
    ),
    off: (
      <>
        <small>Weekends and the holidays all of Australia keeps. A state’s own aren’t known here.</small>
        {onWorkingDays && <Btn kind="quiet" onClick={onWorkingDays}>Move to working days</Btn>}
      </>
    ),
  };
  return (
    <ul className="x-trial-does">
      {all.map((f) => (
        <li key={f.id} data-tone={f.tone}>
          <span className="x-trial-does-name">{f.name}<Better tone={f.tone} /></span>
          <Figure f={f} />
          {f.words && <span className="x-trial-does-say">{f.words}</span>}
          {more[f.id]}
        </li>
      ))}
    </ul>
  );
}
