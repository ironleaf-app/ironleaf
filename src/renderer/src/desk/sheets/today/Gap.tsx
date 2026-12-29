// The ten-minute gap: just before a meeting, the one thing that truly fits, and beside it what there is to raise once you are
// in there. When nothing fits it says so, and nothing is made of it. What chooses is src/shared/ahead/gap.ts.

import { useMemo } from 'react';
import { GAP, inTheGap, type Fit, type Small } from '../../../../../shared/ahead';
import { dueDayWords, midDay } from '../../../../../shared/hub';
import { isFor, namedIn } from '../../../../../shared/named';
import { firstName } from '../../../../../shared/letters';
import { plainText } from '../../../../../shared/plain-text';
import { howLong, type Span } from '../../../../../shared/day-hours';
import { plural } from '../../../../../shared/words';
import { TaskWords } from '../../../components/LinkParts';
import { openMenu } from '../../../components/Menu';
import { useTalk } from '../../../parts/said/raised';
import * as A from '../../../state/actions';
import { startTaskFocus, useFocus } from '../../../state/focus';
import { getState } from '../../../state/store';
import { Tool } from '../../kit/parts';
import { briefly } from '../../kit/words';
import type { AheadView } from '../../work/ahead';
import { whereWords } from '../../work/JobRows';
import type { Job, JobsApi } from '../../work/jobs';
import { listWords } from '../meeting/say';

export interface GapMeet {
  name: string;
  path?: string;
  people: readonly string[];
  at: Span | null;
}

/** The meeting's project: the one its note names, or is filed in. */
function projectOf(path: string | undefined, projects: Iterable<string>): string | null {
  if (!path) return null;
  const said = plainText(String(getState().byPath.get(path)?.props?.project ?? '')).toLowerCase();
  for (const p of projects) {
    const dir = p.slice(0, p.lastIndexOf('/') + 1);
    if ((said && A.titleOf(p).toLowerCase() === said) || (dir && path.startsWith(dir))) return p;
  }
  return null;
}

const whyWords = (f: Fit, today: string): string => {
  const { why } = f;
  if (why.is === 'there') return `It is for ${why.who}, who will be there`;
  if (why.is === 'meeting') return 'It is for the same project as the meeting';
  if (why.is === 'late') return `It is ${plural(why.days, 'day')} late`;
  if (why.is === 'today') return 'It is due today';
  if (why.is === 'begun') return 'It is begun already';
  if (why.is === 'soon') return `It is due ${midDay(dueDayWords(why.due, today))}`;
  return 'It has no day yet';
};
const howWords = ({ min, how }: Fit): string =>
  how.is === 'said' ? `It is down as ${howLong(min)}` : how.is === 'learned' ? `Things like it have taken you about ${howLong(min)}, the ${how.n} times you timed one` : `That sort of thing is usually about ${howLong(min)}`;

export function GapBand({ a, api, until, next, not, onNot, onAgain }: { a: AheadView; api: JobsApi; until: number; next: GapMeet; not: ReadonlySet<string>; onNot(keys: readonly string[]): void; onAgain(): void }) {
  const focus = useFocus();
  const talk = useTalk(next.path);
  const known = api.data?.known;
  const small = useMemo((): Small[] => [...a.jobs].map(([key, j]) => {
    const words = plainText(j.info.title || j.t.words);
    return { key, words, due: j.t.due ?? null, start: j.t.start ?? null, length: j.t.length, spent: j.t.spent, project: j.t.project ?? null, to: isFor(words, known ?? [], api.me), names: namedIn(words, known ?? [], api.me), after: a.by.get(key)?.after?.some((k) => a.by.has(k)) };
  }), [a, known, api.me]);
  const project = useMemo(() => projectOf(next.path, new Set(small.flatMap((s) => (s.project ? [s.project] : [])))), [next.path, small]);
  const fits = inTheGap(small, { until, today: a.today, learned: a.learned, people: next.people, project, not });
  const [one] = fits;
  const job = one && a.jobs.get(one.key);
  const working = focus && a.jobs.size > 0 ? [...a.jobs.values()].find((j) => focus.task.path === j.t.path && focus.task.line === j.t.line) : undefined;
  const raise = talk ? talk.items.filter((x) => !talk.ticked.has(x.key)) : [];
  const others = raise.length ? [] : fits.slice(1, 4);
  const open = next.path && <button type="button" data-main={!job || undefined} onClick={(e) => A.openPath(next.path!, { where: A.whereOf(e) })}>The meeting’s note</button>;
  const on = working ?? job;
  const said = (j: Job) => j.info.title || j.t.words;
  return (
    <section className="t-now" aria-label="Before the meeting">
      <div className="t-now-one">
        <h2>{until < GAP.least ? `“${next.name}” is about to begin` : `${until} minutes before “${next.name}”`}</h2>
        {on ? (
          <>
            <button type="button" className="t-now-name" title={said(on).length > 110 ? said(on) : 'Open it where it is written'} onClick={(e) => A.openAtLine(on.t.path, on.t.line, A.whereOf(e))}>{said(on).length > 110 ? briefly(said(on), 110) : <TaskWords shown={said(on)} written={on.t.words} from={on.t.path} />}</button>
            <p className="t-now-why">{working ? 'You are on it now.' : `${whyWords(one, a.today)}. ${howWords(one)}.`} <span>{whereWords(on)}</span></p>
          </>
        ) : (
          <>
            <p className="t-now-name">{until < GAP.least ? 'Time to go in' : not.size ? 'Nothing else fits in that' : 'Nothing on your list fits in that'}</p>
            {until >= GAP.least && <p className="t-now-why">{raise.length ? 'Look over what there is to raise, or take the minutes for yourself.' : 'Take the minutes for yourself.'}</p>}
          </>
        )}
        <div className="t-now-acts">
          {on && !working && <button type="button" data-main disabled={!api.canEdit} title="A timer until it is time to go in. What you spend is written on the task" onClick={() => void startTaskFocus({ path: on.t.path, line: on.t.line, text: on.t.text, words: on.t.words }, Math.max(1, until - 2))}>Start</button>}
          {on && <button type="button" data-main={working ? true : undefined} disabled={!api.canEdit} onClick={() => api.tick(on.t, true)}>Done</button>}
          {on && !working && <button type="button" onClick={() => onNot([on.t.key])}>Something else</button>}
          {open}
          {!on && not.size > 0 && until >= GAP.least && <button type="button" onClick={onAgain}>Offer them all again</button>}
          {on && <Tool icon="more" name="More for this task" onClick={(e) => openMenu(e.currentTarget, api.menu(on))} />}
        </div>
      </div>
      {raise.length > 0 && talk ? (
        <div className="t-now-then">
          <h3>To raise with {listWords(talk.who.slice(0, 3).map(firstName))}</h3>
          <ul>
            {raise.slice(0, 3).map((x) => <li key={x.key}><button type="button" title="Open the meeting’s note, where it is ticked off as you talk" onClick={(e) => A.openPath(next.path!, { where: A.whereOf(e) })}><span>{briefly(plainText(x.words), 90)}</span></button></li>)}
          </ul>
          {raise.length > 3 && <button type="button" className="t-now-all" onClick={(e) => A.openPath(next.path!, { where: A.whereOf(e) })}>All {raise.length}</button>}
        </div>
      ) : others.length > 0 && !working && (
        <div className="t-now-then">
          <h3>These fit too</h3>
          <ul>
            {others.map((f) => {
              const j = a.jobs.get(f.key);
              return j && <li key={f.key}><button type="button" title="Do this one now" onClick={() => onNot([one.key, ...others.slice(0, others.indexOf(f)).map((x) => x.key)])}><span>{briefly(plainText(said(j)), 60)}</span><small>{howLong(f.min)}</small></button></li>;
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
