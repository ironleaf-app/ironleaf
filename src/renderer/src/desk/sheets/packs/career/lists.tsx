// The applications and interviews as lists, each fact changed where it stands.

import type { Application, Interview } from '../../../../../../shared/career';
import { clockWords } from '../../../../../../shared/clock';
import { APPLICATION_STAGES, INTERVIEW_KINDS, INTERVIEW_OUTCOMES } from '../../../../../../shared/personal-modules';
import { openMenu } from '../../../../components/Menu';
import * as A from '../../../../state/actions';
import { useApp } from '../../../../state/store';
import { Steps } from '../../../kit/figures';
import { Tick } from '../../../kit/parts';
import { Ledger, useFlat } from '../ledger';
import { dueIn, InPlace, shortDay } from '../ph';
import { type CareerView, jobMenu, move, nextStep, openJob, setJob, setTalk, stageMenu, stageName, stepDone, STEPS, stepOf } from './jobs';

/** Where an application is up to: its five steps, and one pressed moves it there. */
export function JobSteps({ a, wide }: { a: Application; wide?: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  return <Steps wide={wide} name={`Where ${a.name} is up to`} of={STEPS} {...stepOf(a)} onPick={canEdit ? (i) => STEPS[i] !== a.stage && move(a, STEPS[i]) : undefined} />;
}
function Stage({ a }: { a: Application }) {
  const canEdit = useApp((s) => s.canEdit);
  const flat = useFlat();
  if (flat) return <>{stageName(a.stage)}</>;
  return (
    <span className="pk-line">
      <JobSteps a={a} />
      {canEdit ? <button type="button" className="g-press" aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, stageMenu(a))}>{stageName(a.stage)}</button> : <span>{stageName(a.stage)}</span>}
    </span>
  );
}

/** The day something is to be done by, said as how far off it is while it is near. */
export const By = ({ a, today }: { a: Application; today: string }) => {
  const late = a.open && (a.nextDays ?? 0) < 0;
  return <span className={late ? 'd-late' : undefined}><InPlace name="By" as="day" value={a.nextDate ?? ''} shown={a.nextDays !== null && a.open && a.nextDays < 14 ? dueIn(a.nextDays) : shortDay(a.nextDate, today)} save={(v) => setJob(a, 'next_date', v)} /></span>;
};

export function JobTable({ m, of, name }: { m: CareerView; of: readonly Application[]; name: string }) {
  const canEdit = useApp((s) => s.canEdit);
  return (
    <Ledger
      name={name}
      first="Role"
      of={of}
      id={(a) => a.path}
      title={(a) => a.role || a.name}
      say={(a) => [a.role && a.company, a.location]}
      near={(a) => a.path}
      past={(a) => ['Rejected', 'Withdrawn', 'Declined'].includes(a.stage)}
      open={(a, e) => openJob(a.path, A.whereOf(e))}
      menu={(a) => jobMenu(a, canEdit)}
      cols={[
        { name: 'Where it is up to', w: 'minmax(200px, max-content)', by: (a) => APPLICATION_STAGES.findIndex((s) => s === a.stage), cell: (a) => <Stage a={a} /> },
        { name: 'What is next', from: 'm', w: 'minmax(140px, 1.4fr)', by: (a) => a.nextStep, cell: (a) => (a.open || a.nextStep) && <InPlace name="What is next" value={a.nextStep} save={(v) => setJob(a, 'next_step', v)} /> },
        { name: 'By', from: 'm', w: 'minmax(92px, max-content)', by: (a) => a.nextDate, cell: (a) => (a.open || a.nextDate) && <By a={a} today={m.today} /> },
        { name: 'Applied', from: 'l', under: false, w: 'minmax(92px, max-content)', by: (a) => a.applied, cell: (a) => <InPlace name="Applied" as="day" value={a.applied ?? ''} shown={shortDay(a.applied, m.today)} save={(v) => setJob(a, 'applied', v)} /> },
        ...(of.some((a) => a.salary) ? [{ name: 'Pay', from: 'xl' as const, under: false as const, w: 'minmax(92px, max-content)', by: (a: Application) => a.salary, cell: (a: Application) => <InPlace name="Pay" value={a.salary} save={(v) => setJob(a, 'salary', v)} /> }] : []),
      ]}
    />
  );
}

/** What is to be done next on each, the soonest first. A tick writes it down as done. */
export function StepTable({ m, of }: { m: CareerView; of: readonly Application[] }) {
  const canEdit = useApp((s) => s.canEdit);
  return (
    <Ledger
      name="Next steps"
      first="What to do"
      of={of}
      id={(a) => a.path}
      title={(a) => a.nextStep || 'Follow up'}
      say={(a) => a.name}
      near={(a) => a.path}
      tick={(a) => <Tick on={false} name={`${a.nextStep || 'Follow up'}, done`} disabled={!canEdit} onChange={() => stepDone(a)} />}
      open={(a, e) => openJob(a.path, A.whereOf(e))}
      menu={(a) => [{ label: 'Change what is next', icon: 'flag', disabled: !canEdit, run: () => nextStep(a) }, { separator: true }, ...jobMenu(a, canEdit)]}
      cols={[{ name: 'By', w: 'minmax(96px, max-content)', by: (a) => a.nextDate, cell: (a) => <By a={a} today={m.today} /> }]}
    />
  );
}

export function TalkTable({ m, of, name, short }: { m: CareerView; of: readonly Interview[]; name: string; short?: boolean }) {
  return (
    <Ledger
      name={name}
      first="Interview"
      of={of}
      id={(i) => `${i.application}${i.row}`}
      title={(i) => i.company || i.applicationName}
      say={(i) => i.role}
      near={(i) => i.application}
      open={(i, e) => openJob(i.application, A.whereOf(e))}
      cols={[
        { name: 'Day', w: 'minmax(96px, max-content)', by: (i) => i.date, cell: (i) => <InPlace name="Day" as="day" value={i.date ?? i.dateWords} shown={shortDay(i.date, m.today) || i.dateWords} save={setTalk(i, 'date')} /> },
        { name: 'Time', w: 'minmax(76px, max-content)', by: (i) => i.time, cell: (i) => <InPlace name="Time" as="time" value={i.time} shown={i.time && clockWords(i.time)} save={setTalk(i, 'time')} /> },
        { name: 'Kind', from: 'm', by: (i) => i.kind, cell: (i) => <InPlace name="Kind" value={i.kind} of={['', ...INTERVIEW_KINDS]} save={setTalk(i, 'interview_kind')} /> },
        ...(short
          ? []
          : [
              { name: 'With', from: 'm' as const, by: (i: Interview) => i.with, cell: (i: Interview) => <InPlace name="With" value={i.with} save={setTalk(i, 'with')} /> },
              { name: 'Where', from: 'l' as const, by: (i: Interview) => i.where, cell: (i: Interview) => <InPlace name="Where" value={i.where} save={setTalk(i, 'place')} /> },
              { name: 'How it went', from: 'm' as const, by: (i: Interview) => i.outcome, cell: (i: Interview) => <InPlace name="How it went" value={i.outcome} of={['', ...INTERVIEW_OUTCOMES]} save={setTalk(i, 'outcome')} /> },
            ]),
      ]}
    />
  );
}
