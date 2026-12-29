// The day mends itself: a meeting ran over, or a job's time went by. What is left is laid out again beside why, kept with
// one press and taken back with one Undo; whoever is kept waiting has a message drafted. What works it out is
// src/shared/mend.ts.

import { useMemo, useState } from 'react';
import { TASK_LENGTH, timeText } from '../../../../../shared/day-hours';
import { timeMinutes } from '../../../../../shared/clock';
import { dueDayWords, midDay as mid } from '../../../../../shared/hub';
import { firstName, slippedLetter, type Letter as Words } from '../../../../../shared/letters';
import { mendDay, type Mended } from '../../../../../shared/mend';
import { namedIn } from '../../../../../shared/named';
import { todayDataSync } from '../../../lib/todayData';
import { useFocus } from '../../../state/focus';
import { clockOf } from '../../kit/figures';
import { useStill } from '../../kit/still';
import { briefly } from '../../kit/words';
import type { AheadView } from '../../work/ahead';
import type { Job, JobsApi } from '../../work/jobs';
import { Letter } from '../../work/Letter';
import { listWords } from '../meeting/say';
import { many, some } from './say';
import type { DayMeet } from './useDay';

/** What was left as it is today, and who is still to be told of what moved: kept while the app is open. */
let kept: { day: string; left: string; tell: Words[] } = { day: '', left: '', tell: [] };
const midDay = (iso: string, today: string) => mid(dueDayWords(iso, today));
const dayInLetter = (iso: string, today: string) => midDay(iso, today).replace(/^(?=\p{Lu})/u, 'on ');
const keyOf = (m: Mended) => [m.over?.name ?? '', ...m.slipped, ...m.tell.flatMap((t) => (t.meeting ? [t.meeting.name] : []))].join('\n');

export function Mend({ a, api, minute, meets }: { a: AheadView; api: JobsApi; minute: number; meets: readonly DayMeet[] }) {
  const [, again] = useState(0);
  const [writing, setWriting] = useState<Words | null>(null);
  const focus = useFocus();
  const { today } = a;
  if (kept.day !== today) kept = { day: today, left: '', tell: [] };
  const known = api.data?.known;
  const timed = useMemo(() => {
    const me = todayDataSync()?.me ?? null;
    return (api.jobs ?? []).filter((j) => j.t.due === today && j.t.time && j.info.ownership === 'mine' && !j.t.reminder && !api.ticked.get(j.t.key)).map((j) => {
      const words = j.info.title || j.t.words;
      const people = namedIn(j.t.words, known ?? [], me);
      return { key: j.t.key, words, at: timeMinutes(j.t.time!)!, min: j.t.length ?? TASK_LENGTH, people, need: (a.by.get(j.t.key)?.pressing ?? 0) * 2 + Math.min(3, a.laid.holds.get(j.t.key) ?? 0) + (people.length ? 1 : 0) };
    });
  }, [api.jobs, api.ticked, known, a, today]);
  const days = useMemo(() => {
    // What a day has over: its room, less what is due or planned on it already.
    const on = new Map<string, number>();
    for (const j of api.jobs ?? []) if (j.info.ownership === 'mine') for (const iso of new Set([j.t.due, j.t.scheduled])) if (iso) on.set(iso, (on.get(iso) ?? 0) + (a.by.get(j.t.key)?.min ?? TASK_LENGTH));
    return a.rooms.slice(1).filter((r) => !r.off).map((r) => ({ iso: r.iso, left: r.min - (on.get(r.iso) ?? 0) }));
  }, [a, api.jobs]);
  const working = focus && (api.jobs ?? []).find((j) => j.t.path === focus.task.path && j.t.line === focus.task.line)?.t.key;
  const worked = useMemo(
    () => mendDay({ minute, jobs: timed, days, working: working || undefined, meets: meets.flatMap((m) => (m.at && !m.event?.free ? [{ ...m.at, name: m.name, people: m.people, meant: m.meant }] : [])) }),
    [minute, timed, days, working, meets],
  );
  const got = useStill(worked);
  const put = (patch: Partial<typeof kept>) => (kept = { ...kept, ...patch }, again((n) => n + 1));
  const jobs = new Map(timed.map((j) => [j.key, j]));
  // A tick or a move since: what is drawn is only ever of what is still so.
  const m = got && got.slipped.every((k) => jobs.has(k)) && got.moves.every((x) => jobs.has(x.key)) && got.later.every((x) => jobs.has(x.key)) ? got : null;
  const letter = (t: Mended['tell'][number]): Words => slippedLetter({ who: t.who, meeting: t.meeting, jobs: m!.later.filter((l) => t.jobs.includes(l.key)).map((l) => ({ words: jobs.get(l.key)!.words, day: dayInLetter(l.day, today) })), clock: clockOf });
  const write = (of: readonly Words[]) => of.map((l) => <button key={l.who} type="button" onClick={() => setWriting(l)}>Write to {firstName(l.who)}</button>);
  const slip = writing && <Letter of={writing} onClose={() => setWriting(null)} onDone={() => put({ tell: kept.tell.filter((t) => t.who !== writing.who) })} />;

  if (!m || kept.left === keyOf(m)) {
    if (!kept.tell.length) return slip;
    return (
      <section className="t-mend" aria-label="Who to tell">
        <div>
          <h2>{listWords(kept.tell.map((t) => t.who))} may want to know</h2>
          <p>{kept.tell.length === 1 ? 'What moved to another day names them.' : 'What moved to another day names each of them.'} The message is written. You read it and send it.</p>
          <div className="t-mend-acts">{write(kept.tell)}<button type="button" onClick={() => put({ tell: [] })}>No need</button></div>
        </div>
        {slip}
      </section>
    );
  }

  const over = m.over && meets.find((x) => x.name === m.over!.name && x.meant !== undefined);
  const late = m.tell.filter((t) => t.meeting);
  const next = late[0]?.meeting;
  const moving = m.moves.length + m.later.length;
  const one = m.slipped.length === 1 ? jobs.get(m.slipped[0])! : null;
  const title = over ? (over.is === 'now' ? `“${over.name}” is still going` : `“${over.name}” ran over`) : one ? 'One thing’s time has gone by' : `${some(m.slipped.length, 'thing', 'things', true)} had a time that has gone by`;
  const room = m.moves.length && m.later.length ? `${many(m.moves.length, true)} still ${m.moves.length === 1 ? 'fits' : 'fit'} today, and ${many(m.later.length)} ${m.later.length === 1 ? 'moves' : 'move'} to a day with room.` : m.moves.length ? (over ? 'What lost its time still fits today.' : moving === 1 ? 'There is still room for it today.' : 'There is still room for them today.') : m.later.length ? `There is no room left today, so ${over ? 'what lost its time moves' : moving === 1 ? 'it moves' : 'they move'} to a day that has it.` : '';
  const says = [
    over?.meant !== undefined && over.at && (over.ends ? `It was to end at ${clockOf(over.meant)}.` : over.is === 'now' ? `It began at ${clockOf(over.at.from)}.` : ''),
    next && `“${next.name}” at ${clockOf(next.from)} will start about ${next.late} minutes late.`,
    room,
  ].filter(Boolean).join(' ');
  const keep = () => {
    const to = new Map<string, { due: string; time: string | null }>([...m.moves.map((x) => [x.key, { due: today, time: timeText(x.from) }] as const), ...m.later.map((x) => [x.key, { due: x.day, time: null }] as const)]);
    const list = [...to.keys()].flatMap((k): Job['t'][] => { const t = a.jobs.get(k)?.t; return t ? [t] : []; });
    put({ tell: m.tell.filter((t) => t.jobs.length).map((t) => ({ ...letter({ ...t, meeting: undefined }) })) });
    void api.change(list, (t) => ({ ...to.get(t.key)!, ...(to.get(t.key)!.due > today && t.scheduled && t.scheduled <= today && { unplan: true }) }), (n) => (n === 1 ? (m.moves.length ? `Moved to ${clockOf(m.moves[0].from)}.` : `Moved to ${midDay(m.later[0].day, today)}.`) : `${some(n, 'thing', 'things', true)} moved.`));
  };
  return (
    <section className="t-mend" aria-label="The day has slipped" data-two={moving > 0 || undefined}>
      <div>
        <h2>{title}</h2>
        {says && <p>{says}</p>}
        <div className="t-mend-acts">
          {moving > 0 && <button type="button" data-main disabled={!api.canEdit} onClick={keep}>{moving === 1 ? 'Move it' : moving === 2 ? 'Move both' : `Move all ${many(moving)}`}</button>}
          {write(late.map((t) => letter({ ...t, jobs: [] })))}
          <button type="button" onClick={() => put({ left: keyOf(m) })}>Leave it</button>
        </div>
      </div>
      {moving > 0 && (
        <ul aria-label="What moves">
          {[...m.moves.map((x) => ({ key: x.key, to: clockOf(x.from), gave: x.gave })), ...m.later.map((x) => ({ key: x.key, to: midDay(x.day, today), gave: !m.slipped.includes(x.key) }))].map((x) => (
            <li key={x.key}>
              <span title={jobs.get(x.key)!.words}>{briefly(jobs.get(x.key)!.words, 72)}{x.gave && <small>Gives its place to something more pressing</small>}</span>
              <time><s>{clockOf(jobs.get(x.key)!.at)}</s> {x.to}</time>
            </li>
          ))}
        </ul>
      )}
      {slip}
    </section>
  );
}
