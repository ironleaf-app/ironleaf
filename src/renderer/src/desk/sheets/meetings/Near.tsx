// A meeting under the pointer in a list: what was agreed, to tick; what was decided; who was there; and the last time
// before it. One still to come says what there is to talk about.

import { stoodSaid } from '../../../../../shared/meets/stood';
import { useMemo } from 'react';
import { timeMinutes } from '../../../../../shared/clock';
import { howLong } from '../../../../../shared/day-hours';
import { howAgreed, lastBefore } from '../../../../../shared/meeting-sums';
import { DEFAULT_FILTER, type TaskFilter } from '../../../../../shared/tasks';
import * as A from '../../../state/actions';
import { useWork } from '../../../state/workModules';
import { Bricks, clockOf, Who } from '../../kit/figures';
import { Tick, Word } from '../../kit/parts';
import { bared } from '../../kit/words';
import { useJobs, whenWords } from '../../work/jobs';
import { bare, dayWords, midDay } from '../meeting/say';
import { decided, gist, isDone, type MeetingsView } from './data';
import { agreedWords } from './List';

const EVERY: TaskFilter = { ...DEFAULT_FILTER, status: 'all' };

export function NearMeeting({ path }: { path: string }) {
  const { data: view } = useWork<MeetingsView>('meetings');
  const api = useJobs(EVERY);
  const m = view?.meetings.find((x) => x.path === path);
  const before = useMemo(() => (m && view ? lastBefore(m, view.meetings) : null), [m, view]);
  if (!m || !view) return null;
  const { today } = view;
  const jobs = (api.jobs ?? []).filter((j) => j.t.path === path);
  const sums = howAgreed(m.actions.map((a) => ({ done: isDone(a), due: a.due })), today);
  const over = m.date < today || !!m.summary || m.transcripts > 0;
  const talk = m.agenda.filter((a) => !a.done);
  const asked = m.questions.filter((q) => !q.answered);
  const left = before?.actions.filter((a) => !isDone(a)).length ?? 0;
  const from = timeMinutes(m.time);
  return (
    <div className="pj-look pp-look">
      <p className="pp-look-when">{m.dated ? dayWords(m.date, today) : 'No day set'}{!!from && ` at ${clockOf(from)}`}{m.minutes ? `, ${howLong(m.minutes)}` : ''}{m.project && `, for ${m.project}`}</p>
      {gist(m) && over && <p>{gist(m)}</p>}
      {!over && talk.length > 0 && <><h3>To talk about</h3><ul>{talk.slice(0, 6).map((a) => <li key={a.line}><span>{bared(a.text)}</span></li>)}</ul></>}
      {m.actions.length > 0 && (
        <>
          <h3 className="pp-look-agreed"><span>Agreed, {agreedWords(sums).toLowerCase()}</span><Bricks {...sums} /></h3>
          <ul>
            {jobs.slice(0, 7).map((j) => {
              const done = api.ticked.get(j.t.key) ?? j.t.done;
              return (
                <li key={j.t.key} data-done={done || undefined}>
                  <Tick on={done} name={`${done ? 'Not done' : 'Done'}: ${j.info.title || j.t.words}`} disabled={!api.canEdit} onChange={(on) => api.tick(j.t, on)} />
                  <span><button type="button" onClick={(e) => A.openAtLine(j.t.path, j.t.line, A.whereOf(e))}>{bared(j.info.title || j.t.words)}</button>{j.who && <small>{j.who}</small>}</span>
                  <time data-late={(!done && (j.info.group === 'late' || j.info.group === 'stale')) || undefined}>{!done && whenWords(j, api.today)}</time>
                </li>
              );
            })}
          </ul>
          {jobs.length > 7 && <p className="pp-look-more"><button type="button" className="d-link" onClick={(e) => A.openPath(m.path, { where: A.whereOf(e) })}>And {jobs.length - 7} more</button></p>}
        </>
      )}
      {m.decisions.length > 0 && <><h3>Decided</h3><ul>{m.decisions.slice(0, 5).map((d) => { const { name, who, stood } = decided(d.text, m.people); return <li key={d.line}><span>{name}{who && <small>{who}</small>}{stood && <small>{stoodSaid(stood)}</small>}</span></li>; })}</ul></>}
      {asked.length > 0 && <><h3>Not answered yet</h3><ul>{asked.slice(0, 3).map((q) => <li key={q.line}><span>{q.what}{q.owner && <small>for {q.owner}</small>}</span></li>)}</ul></>}
      {m.people.length > 0 && <><h3>{over ? 'Who was there' : 'Who is coming'}</h3><p className="pp-look-who">{m.people.slice(0, 8).map((p) => <span key={p}><Who name={p} size="small" />{p}</span>)}</p></>}
      {before && (
        <p className="pj-look-say">
          {before.series && before.series === m.series ? 'The one before was' : 'You last met'} {midDay(dayWords(before.date, today)).replace(/^(?=\p{Lu})/u, 'on ')}: <Word onClick={(e) => A.openPath(before.path, { where: A.whereOf(e) })}>{bare(before.title)}</Word>{left > 0 && `, with ${left} still open from it`}.
        </p>
      )}
    </div>
  );
}
