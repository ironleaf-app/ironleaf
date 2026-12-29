// Back at your desk: the first day back after days away. The five things that matter, who is waiting and what moved; the rest
// of the day is one press away. What chooses the five is src/shared/back.ts.

import { useEffect, useMemo, useState } from 'react';
import { whatMatters, whoWaits, type BackPromise, type BackTask, type Matters } from '../../../../../shared/back';
import { daysApart, midDay, plainDay } from '../../../../../shared/hub';
import { isFor } from '../../../../../shared/named';
import type { MovedSince } from '../../../../../shared/then-now';
import { plural } from '../../../../../shared/words';
import { todayDataSync } from '../../../lib/todayData';
import * as A from '../../../state/actions';
import { runCommand } from '../../../state/commands';
import { openPersonByName } from '../../../state/openRef';
import { useApp } from '../../../state/store';
import { Icon } from '../../../components/Icon';
import { clockOf, Who } from '../../kit/figures';
import { Btn, Part, Row, Rows, Tick, Wait } from '../../kit/parts';
import { useReading } from '../../kit/reading';
import type { AheadView } from '../../work/ahead';
import { wholeDay, type Back as Gap } from '../../work/here';
import type { JobsApi } from '../../work/jobs';
import { listWords } from '../meeting/say';
import { changedWords } from '../projects/ThenNow';
import { usePromiseActs, type usePromises } from './Promised';
import { some } from './say';
import type { DayMeet } from './useDay';

const MOST = 6;

export function backSays(gap: Gap): string {
  const n = daysApart(gap.from, gap.to) + 1;
  return `You were away ${some(n, 'day')}, from ${midDay(plainDay(gap.from, gap.on))} to ${midDay(plainDay(gap.to, gap.on))}. This is what matters; the rest can wait until you ask for it.`;
}

export function BackAtDesk({ gap, api, a, meets, minute, promises, rest }: { gap: Gap; api: JobsApi; a: AheadView; meets: readonly DayMeet[]; minute: number; promises: ReturnType<typeof usePromises>; rest: string }) {
  const revision = useApp((s) => s.revision);
  const moved = useReading<MovedSince>(gap.from, [revision], () => window.nv.said.movedSince(gap.from).catch(() => ({ projects: [], wrote: [] })));
  const { today } = a;
  const day = (iso: string) => midDay(plainDay(iso, today));
  const said = usePromiseActs(today, a);
  const known = api.data?.known;
  const tasks = useMemo<BackTask[]>(() => {
    const me = todayDataSync()?.me ?? null;
    return (api.jobs ?? []).filter((j) => j.info.ownership === 'mine' && !j.t.reminder && !j.t.done && !api.ticked.get(j.t.key)).map((j) => ({ key: j.t.key, words: j.info.title || j.t.words, due: j.t.due ?? null, who: isFor(j.t.words, known ?? [], me), holds: a.laid.holds.get(j.t.key) ?? 0, pressing: a.by.get(j.t.key)?.pressing ?? 0, startBy: a.laid.startBy.get(j.t.key) ?? null, project: j.t.project ?? null }));
  }, [api.jobs, api.ticked, known, a]);
  const mine = useMemo<BackPromise[]>(() => (promises ?? []).filter((p) => !said.gone.has(p.key)).map((p) => ({ key: p.key, words: p.words, to: p.to, by: p.by, day: p.day })), [promises, said.gone]);
  // The five hold still while they are worked through: one done stays, ticked, and nothing comes in above the next.
  const [five, setFive] = useState<Matters[] | null>(null);
  useEffect(() => {
    if (!five && api.jobs && promises) setFive(whatMatters({ today, from: gap.from, tasks, promises: mine, minute, meets: meets.map((m) => ({ id: m.id, name: m.name, from: m.at?.from ?? null, people: m.people, ready: !!m.path })) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [five, api.jobs, promises]);

  const waiting = useMemo(() => (moved ? whoWaits({ today, tasks, promises: mine, wrote: moved.wrote }) : []), [moved, today, tasks, mine]);
  const [every, setEvery] = useState<readonly string[]>([]);
  const most = (of: string) => (every.includes(of) ? Infinity : MOST);
  const all = (of: string, n: number) => n > MOST && <Btn kind="quiet" onClick={() => setEvery((was) => (was.includes(of) ? was.filter((x) => x !== of) : [...was, of]))}>{every.includes(of) ? 'Fewer' : `All ${n}`}</Btn>;
  if (!five) return <Wait lines={7} name="Looking at what matters" />;

  const why = (x: Matters): string => {
    const w = x.why;
    if (w.is === 'waits') return `${w.who.split(' ')[0]} has waited since ${day(w.since)}`;
    if (w.is === 'holds') return `${plural(w.n, 'other thing')} ${w.n === 1 ? 'waits' : 'wait'} on it`;
    if (w.is === 'fell') return `Its day was ${day(w.day)}`;
    if (w.is === 'late') return `Late since ${day(w.day)}`;
    if (w.is === 'last') return 'Today is the last day to start it';
    if (w.is === 'meet') return `${w.from === null ? 'Today' : `At ${clockOf(w.from)}`}${w.ready ? '' : ', with nothing written for it yet'}`;
    return 'Due today';
  };
  const row = (x: Matters) => {
    if (x.is === 'meet') {
      const m = meets.find((y) => y.id === x.id);
      return m && <Row key={x.id} name={m.name} lead={<span className="t-back-lead"><Icon name="people" size={16} /></span>} facts={<span>{why(x)}{m.people.length ? `, with ${listWords(m.people.slice(0, 3))}` : ''}</span>} onOpen={m.path ? (e) => A.openPath(m.path!, { where: A.whereOf(e) }) : () => void runCommand('meetings')} />;
    }
    if (x.is === 'promise') {
      const p = promises?.find((y) => y.key === x.id);
      return p && <Row key={x.id} name={p.words} done={said.gone.has(p.key)} tick={<Tick on={said.gone.has(p.key)} name={`Done: ${p.words}`} onChange={() => said.put(p, 'Done, and off the list.')} />} facts={<><span>{why(x)}</span><span>You said so in {p.title}</span></>} onOpen={(e) => A.openAtLine(p.path, p.line, A.whereOf(e))} menu={() => said.menu(p)} />;
    }
    const j = api.jobs?.find((y) => y.t.key === x.id);
    if (!j) return null;
    const done = api.ticked.get(j.t.key) ?? j.t.done;
    return <Row key={x.id} name={j.info.title || j.t.words} done={done} tick={<Tick on={done} name={`Done: ${j.t.words}`} disabled={!api.canEdit} onChange={(on) => api.tick(j.t, on)} />} facts={<><span>{why(x)}</span>{j.t.projectName && <span>{j.t.projectName}</span>}</>} onOpen={(e) => A.openAtLine(j.t.path, j.t.line, A.whereOf(e))} />;
  };
  return (
    <div className="d-spread t-back">
      <div>
        <Part name={five.length === 5 ? 'The five that matter' : 'What matters'}>
          {five.length ? <Rows name="What matters">{five.map(row)}</Rows> : <p className="t-back-none">Nothing of yours came due while you were away.</p>}
          <div className="t-back-rest"><Btn kind="main" onClick={() => wholeDay(true)}>Show the whole day</Btn>{rest && <span>{rest}</span>}</div>
        </Part>
      </div>
      <div>
        {waiting.length > 0 && (
          <Part name="Who is waiting" count={waiting.length}>
            <Rows name="Who is waiting">
              {waiting.slice(0, most('who')).map((w) => (
                <Row
                  key={w.who}
                  name={w.who}
                  lead={<Who name={w.who} size="small" />}
                  say={[...w.owed.map((o) => o.words), ...w.wrote.map((o) => `Wrote “${o.title}”`)].slice(0, 3).join('. ')}
                  aside={`Since ${day([...w.owed.map((o) => o.since), ...w.wrote.map((o) => o.day)].sort()[0])}`}
                  onOpen={(e) => (w.owed.length ? void openPersonByName(w.who) : A.openPath(w.wrote[0].path, { where: A.whereOf(e) }))}
                />
              ))}
            </Rows>
            {all('who', waiting.length)}
          </Part>
        )}
        {!moved && <Wait lines={5} name="Looking at what moved" />}
        {!!moved?.projects.length && (
          <Part name="What moved" count={moved.projects.length}>
            <Rows name="What moved">
              {moved.projects.slice(0, most('moved')).map((p) => (
                <Row
                  key={p.path}
                  name={p.name}
                  say={p.changes ? changedWords(p.changes, false) : undefined}
                  facts={p.notes.length ? <span>{p.notes.length > 2 ? `${plural(p.notes.length, 'note')} written in` : `Written in ${listWords(p.notes.map((n) => n.title))}`}</span> : undefined}
                  onOpen={(e) => A.openPath(p.path, { where: A.whereOf(e) })}
                />
              ))}
            </Rows>
            {all('moved', moved.projects.length)}
          </Part>
        )}
        {moved && !waiting.length && !moved.projects.length && <Part name="While you were away"><p className="t-back-none">Nobody is waiting, and nothing in your projects moved.</p></Part>}
      </div>
      {said.slip}
    </div>
  );
}
