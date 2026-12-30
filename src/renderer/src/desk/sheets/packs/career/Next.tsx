// Career opens on the board: each application in the lane it is up to, moved along by dragging. What is to be done next
// and the interviews coming stand under it, and their days on a line above.

import type { Application } from '../../../../../../shared/career';
import { useApp } from '../../../../state/store';
import { None, Part, Tick } from '../../../kit/parts';
import { DayLine } from '../dayline';
import { Board } from '../board';
import { useNarrow, type Kind } from '../narrow';
import { askDay } from '../pw/parts';
import { type CareerView, jobMenu, move, newJob, nextTalk, openJob, setJob, setTalk, stepDone, STEPS, talkDay } from './jobs';
import { By, StepTable, TalkTable } from './lists';

const quiet = (a: Application) => a.open && a.stage !== 'Saved' && !a.nextStep && !a.nextDate && !nextTalk(a);
const kinds = (steps: boolean, talks: boolean): Kind<Application>[] => [
  { id: 'open', label: 'open', is: (a) => a.open },
  ...(talks ? [{ id: 'talk', label: 'with an interview coming', is: (a: Application) => a.open && !!nextTalk(a) }] : []),
  ...(steps ? [{ id: 'late', label: 'next steps late', one: 'next step late', tone: 'late' as const, is: (a: Application) => a.open && (a.nextDays ?? 0) < 0 }] : []),
  { id: 'quiet', label: 'waiting to hear', is: quiet },
  { id: 'offer', label: 'offers', one: 'offer', is: (a) => a.stage === 'Offer' },
];

export function Next({ m, interviews, steps }: { m: CareerView; interviews: boolean; steps: boolean }) {
  const { numbers, of } = useNarrow(kinds(steps, interviews), m.applications);
  const open = of.filter((a) => a.open);
  const todo = steps ? open.filter((a) => a.nextStep || a.nextDate).sort((a, b) => (a.nextDate ?? '9').localeCompare(b.nextDate ?? '9')) : [];
  const talks = interviews ? m.upcoming.filter((i) => of.some((a) => a.path === i.application)) : [];
  if (!m.applications.length) return <None title="No applications yet">The role, the company and where each is up to.</None>;
  return (
    <>
      <div className="pk-top">{numbers}</div>
      <div>
        <Ahead m={m} todo={todo} talks={talks} />
        <Lanes of={of} m={m} steps={steps} />
        {(todo.length > 0 || talks.length > 0) && (
          <div className="d-spread ps-two">
            {todo.length > 0 && <Part name="Next steps" count={todo.length}><StepTable m={m} of={todo} /></Part>}
            {talks.length > 0 && <Part name="Interviews coming" count={talks.length}><TalkTable name="Interviews coming" short m={m} of={talks} /></Part>}
          </div>
        )}
      </div>
    </>
  );
}

/** The days ahead on one line: interviews and what is to be done by when. Pressed or dragged, a day is changed. */
function Ahead({ m, todo, talks }: { m: CareerView; todo: Application[]; talks: CareerView['upcoming'] }) {
  const canEdit = useApp((s) => s.canEdit);
  const all = [
    ...talks.map((i) => ({ id: `${i.application}|${i.row}`, iso: i.date!, name: `${i.kind && i.kind !== 'Other' ? i.kind : 'Interview'}, ${i.company || i.applicationName}`, is: 'next' as const, set: setTalk(i, 'date'), open: i.application })),
    ...todo.filter((a) => a.nextDate).map((a) => ({ id: a.path, iso: a.nextDate!, name: a.nextStep || 'Follow up', is: a.nextDays! < 0 ? ('late' as const) : ('next' as const), set: (v: string) => setJob(a, 'next_date', v), open: a.path })),
  ];
  if (all.length < 2) return null;
  const at = (id: string) => all.find((x) => x.id === id)!;
  return (
    <Part name="The days ahead">
      <DayLine name="The days ahead" today={m.today} of={all} onOpen={(id) => (canEdit ? askDay({ title: at(id).name, value: at(id).iso, save: at(id).set }) : openJob(at(id).open))} onMove={canEdit ? (id, to) => void at(id).set(to) : undefined} />
    </Part>
  );
}

function Lanes({ m, of, steps }: { m: CareerView; of: Application[]; steps: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  return (
    <Part name="Where each is up to" count={of.filter((a) => STEPS.includes(a.stage)).length}>
      <Board
        name="Applications"
        id={(a) => a.path}
        title={(a) => a.role || a.name}
        note={(a) => a.path}
        open={(a, e) => openJob(a.path, e?.ctrlKey || e?.metaKey || e?.button === 1 ? 'beside' : undefined)}
        menu={(a) => jobMenu(a, canEdit)}
        put={canEdit ? (a, stage) => stage !== a.stage && move(a, stage) : undefined}
        lanes={STEPS.map((s) => ({ id: s, label: s, mark: s === 'Offer' || s === 'Accepted' ? 'leaf' : undefined, rows: of.filter((a) => a.stage === s), add: canEdit ? () => newJob(m, s) : undefined }))}
        more={(a) => {
          const talk = nextTalk(a);
          const place = [a.role && a.company, a.location].filter(Boolean).join(', ');
          return (
            <>
              {place && <span>{place}</span>}
              {talk && <span>Interview {talkDay(talk, m.today)}</span>}
              {steps && a.open && (a.nextStep || a.nextDate) && (
                <span className="pk-next">
                  <Tick on={false} name={`${a.nextStep || 'Follow up'}, done`} disabled={!canEdit} onChange={() => stepDone(a)} />
                  <b>{a.nextStep || 'Follow up'}</b>
                  {a.nextDate && <By a={a} today={m.today} />}
                </span>
              )}
              {quiet(a) && a.waiting !== null && a.waiting > 0 && <span>{a.waiting === 1 ? '1 day' : `${a.waiting} days`} since you applied</span>}
            </>
          );
        }}
      />
    </Part>
  );
}
