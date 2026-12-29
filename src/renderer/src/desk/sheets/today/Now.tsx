// Now: the one thing to do next, why it is that, and whether it fits before the next meeting. "Something else" is always
// a fair answer, and what comes after stands beside it. What chooses is src/shared/ahead.

import { useMemo, useState } from 'react';
import { howLong } from '../../../../../shared/day-hours';
import { plainDay } from '../../../../../shared/hub';
import { FOCUS_LENGTHS } from '../../../../../shared/focus-timer';
import { GAP, goodSays, whyWords, type Pick } from '../../../../../shared/ahead';
import { TaskWords } from '../../../components/LinkParts';
import { openMenu } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { startTaskFocus, useFocus } from '../../../state/focus';
import { clockOf } from '../../kit/figures';
import { briefly } from '../../kit/words';
import { Tool } from '../../kit/parts';
import { nowOf, type AheadView } from '../../work/ahead';
import { whereWords } from '../../work/JobRows';
import type { JobsApi } from '../../work/jobs';
import { useStill } from '../../kit/still';
import { GapBand, type GapMeet } from './Gap';

/** What was turned down today, by day, so it stays turned down when the page is opened again. */
let not: { day: string; keys: ReadonlySet<string> } = { day: '', keys: new Set() };

export function NowBand({ a, api, minute, meets }: { a: AheadView; api: JobsApi; minute: number; meets: readonly (GapMeet & { id: string; is: string })[] }) {
  const [, again] = useState(0);
  const focus = useFocus();
  const timed = useMemo(() => meets.flatMap((m) => (m.at ? [{ ...m.at, name: m.name }] : [])), [meets]);
  if (not.day !== a.today) not = { day: a.today, keys: new Set() };
  const got = nowOf(a, minute, timed, not.keys);
  const turned = not.keys.size > 0;
  const put = (keys: ReadonlySet<string>) => (not = { day: a.today, keys }, again((n) => n + 1));
  // Within a few minutes of a meeting it is another question: what truly fits before it.
  const near = meets.filter((m) => m.at && m.at.from > minute && m.at.from - minute <= GAP.most).sort((x, y) => x.at!.from - y.at!.from)[0];
  const gap = useStill(near && !timed.some((m) => m.from <= minute && m.to > minute) ? near.id : null);
  const before = gap === null ? undefined : meets.find((m) => m.id === gap && m.at && m.at.from > minute);
  if (before) return <GapBand key={before.id} a={a} api={api} until={before.at!.from - minute} next={before} not={not.keys} onNot={(keys) => put(new Set([...not.keys, ...keys]))} onAgain={() => put(new Set())} />;
  if (!got.one) {
    return turned ? (
      <section className="t-now" aria-label="Now">
        <div className="t-now-one"><p className="t-now-why">That is everything there is to choose from today.</p><div className="t-now-acts"><button type="button" onClick={() => put(new Set())}>Start again from the first</button></div></div>
      </section>
    ) : null;
  }
  const { one, until } = got;
  const job = a.jobs.get(one.key);
  if (!job) return null;
  const words = (p: Pick) => { const j = a.jobs.get(p.key); return j ? j.info.title || j.t.words : ''; };
  // With the day's own time gone, or a day off, it is the next day's.
  const day = a.laid.days[0].of.length || a.laid.days[0].min ? a.today : a.laid.days.find((d) => d.of.some((b) => b.key === one.key))?.iso ?? a.today;
  const take = a.takes.get(one.key);
  const on = timed.find((m) => m.from <= minute && m.to > minute);
  const next = timed.filter((m) => m.from > minute).sort((x, y) => x.from - y.from)[0];
  const about = `${take?.from === 'learned' ? 'Things like it take you about' : 'It takes about'} ${howLong(one.min)}`;
  const fits = on
    ? `“${on.name}” is on until ${clockOf(on.to)}. ${about}.`
    : until !== null && next
      ? `${about}, and you have ${howLong(until >= 120 ? until - (until % 5) : until)} before “${next.name}”${one.start ? ', so make a start on it' : ''}.`
      : `${about}.`;
  const working = focus && focus.task.path === job.t.path && focus.task.line === job.t.line;
  const long = FOCUS_LENGTHS.findLast((m) => m <= Math.max(FOCUS_LENGTHS[0], Math.min(one.min, until || one.min))) ?? FOCUS_LENGTHS[0];
  return (
    <section className="t-now" aria-label="Now">
      <div className="t-now-one">
        <h2>{working ? 'On it now' : day > a.today && job.t.due === a.today ? 'Still for today' : day > a.today ? `Next, ${plainDay(day, a.today).replace('Tomorrow', 'tomorrow')}` : on ? 'After this' : 'Now'}</h2>
        <button type="button" className="t-now-name" title={words(one).length > 110 ? words(one) : 'Open it where it is written'} onClick={(e) => A.openAtLine(job.t.path, job.t.line, A.whereOf(e))}>{words(one).length > 110 ? briefly(words(one), 110) : <TaskWords shown={words(one)} written={job.t.words} from={job.t.path} />}</button>
        <p className="t-now-why">{whyWords(one.why, a.today)}. {fits} {one.good && a.good ? `${goodSays(a.good)} ` : ''}<span>{whereWords(job)}</span></p>
        <div className="t-now-acts">
          {!working && <button type="button" data-main disabled={!api.canEdit} title={`A timer for ${howLong(long)}. What you spend is written on the task`} onClick={() => void startTaskFocus({ path: job.t.path, line: job.t.line, text: job.t.text, words: job.t.words }, long)}>Start</button>}
          <button type="button" data-main={working || undefined} disabled={!api.canEdit} onClick={() => api.tick(job.t, true)}>Done</button>
          <button type="button" onClick={() => put(new Set([...not.keys, one.key]))}>Something else</button>
          <Tool icon="more" name="More for this task" onClick={(e) => openMenu(e.currentTarget, api.menu(job))} />
        </div>
      </div>
      {got.then.length > 0 && (
        <div className="t-now-then">
          <h3>Then</h3>
          <ol>
            {got.then.map((p) => (
              <li key={p.key}>
                <button type="button" title={`Do this one now: ${words(p)}`} onClick={() => put(new Set([...not.keys, one.key, ...got.then.slice(0, got.then.indexOf(p)).map((x) => x.key)]))}>
                  <span>{briefly(words(p), 60)}</span>
                  <small>{howLong(p.min)}</small>
                </button>
              </li>
            ))}
          </ol>
          <button type="button" className="t-now-all" onClick={() => A.openSingle('ahead', 'current')}>The weeks ahead</button>
        </div>
      )}
    </section>
  );
}
