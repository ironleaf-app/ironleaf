// Ahead: the next six weeks as they will really go. What has a day is laid into the hours there are, with the last day each
// can be started; what won't fit is said now, while there is still something to be done about it. It is a drawing until
// you keep it: "Keep this week" plans the days of the coming week, and the days things are due stay as they are.

import { plainText } from '../../../../shared/plain-text';
import { useMemo, useState, type DragEvent, type MouseEvent } from 'react';
import { howLong } from '../../../../shared/day-hours';
import { aheadSays, alikeFrom, alikeSays, roomFor, soonDay, whyWords, type Bit, type LaidDay } from '../../../../shared/ahead';
import { daysApart, longDay, midDay } from '../../../../shared/hub';
import { isoDay, todayDay } from '../../../../shared/timeline';
import { minutesWords } from '../../../../shared/task-plan';
import { plural } from '../../../../shared/words';
import { TaskWords } from '../../components/LinkParts';
import { openMenu, type MenuItem } from '../../components/Menu';
import { findCardTask, readTaskDrag, TASK_CARD_MIME } from '../../lib/taskCards';
import * as A from '../../state/actions';
import { showError, toast } from '../../state/store';
import { type Sum, Tally } from '../kit/figures';
import { Btn, Cell, type Col, Keys, Ledger, None, Part, Pick, Row, Rows, SheetPage, Tick, Wait } from '../kit/parts';
import type { SheetProps } from '../sheet';
import { keepPlan, say, useAhead } from '../work/ahead';
import { useEarly } from '../work/early';
import { jobFacts, whereWords } from '../work/JobRows';
import { useJobs, useUndoKey, type Job } from '../work/jobs';
import { Road, type Flag, type OnDay, type Tone } from './ahead/Road';
import { useEntries } from './timeline/Many';
import { liftJob } from './today/DayHours';
import { isMine } from './projects/cards';
import { stepsOf, useWent, type Paced } from './projects/Ends';
import { sureFor } from '../../parts/ways/sure';
import { upper } from '../../../../shared/noticed/say';

type Which = 'week' | 'room' | 'start' | 'miss' | 'late' | 'stuck';
const COLS: Col[] = [{ id: 'tick', w: '18px' }, { id: 'what', w: 'minmax(0, 1fr)' }, { id: 'long', w: '84px', end: true }, { id: 'by', w: '144px', end: true }];
const LENGTHS = [15, 30, 45, 60, 90, 120, 180, 240];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function AheadSheet({ tab, focused }: SheetProps) {
  const api = useJobs();
  const a = useAhead(api);
  const early = useEarly(api, a);
  const [day, setDay] = useState('');
  const [which, setWhich] = useState<Which | null>(null);
  const onKeyDown = useUndoKey(focused);
  const { rows: projects } = useEntries(todayDay());

  const booked = useMemo(() => {
    const out = new Map<string, OnDay[]>();
    for (const m of a?.meetings ?? []) if (!m.over) out.set(m.day, [...(out.get(m.day) ?? []), { name: m.name, min: m.at ? m.at.to - m.at.from : 0 }]);
    return out;
  }, [a?.meetings]);
  const went = useWent(api);
  const flags = useMemo(() => {
    if (!a) return [];
    const last = a.rooms.at(-1)!.iso;
    const land = new Map<string, { left: number; last: string | null }>();
    for (const w of a.work) if (w.project) {
      const p = land.get(w.project) ?? { left: 0, last: '' };
      const l = a.laid.lands.get(w.key) ?? null;
      land.set(w.project, { left: p.left + 1, last: p.last === null || l === null ? null : l > p.last ? l : p.last });
    }
    const out = (projects ?? []).flatMap((p) => (p.done ? [] : p.marks.filter((m) => (m.kind === 'date' || m.kind === 'due') && !m.done).map((m) => ({ p, m, iso: isoDay(m.day) }))))
      .filter((x) => x.iso >= a.today && x.iso <= last)
      // A project's own last day and a key date on it are one flag.
      .filter((x, _, all) => x.m.kind !== 'due' || !all.some((y) => y.p === x.p && y.m.kind === 'date' && y.iso === x.iso));
    const paced = new Map<string, Paced>();
    const pacedOf = (path: string): Paced => { let is = paced.get(path); if (!is) { const jobs = (api.jobs ?? []).filter((j) => j.t.project === path); paced.set(path, (is = { steps: stepsOf(jobs, a), went: went ?? [], today: a.today, jobs: new Map(jobs.map((j) => [j.t.key, j])) })); } return is; };
    return out.sort((x, y) => x.iso.localeCompare(y.iso)).map((x) => {
      const end = x.m.kind === 'due' || x.p.due === x.m.day;
      const is = sureFor(pacedOf(x.p.path), { id: x.m.id, words: x.m.words, day: x.iso, end });
      return { id: x.m.id, iso: x.iso, project: x.p.path, projectName: x.p.name, end, ...(is ? { sure: is.sure, why: is.why } : {}), name: x.m.kind === 'due' ? `${x.p.name} due` : x.m.words, say: `${x.m.kind === 'due' ? 'Due' : x.m.words}, ${x.p.name}, ${longDay(x.iso, a.today)}${is ? `, ${is.sure}. ${is.why}` : ''}`, ...(land.get(x.p.path) ?? { left: 0, last: '' }) };
    });
  }, [a, projects, api.jobs, went]);

  if (!a) return <SheetPage tab={tab} room="wide" title="Ahead"><Wait lines={8} name="Laying out the weeks" /></SheetPage>;
  const { today, laid, by } = a;
  const missed = new Map(laid.misses.map((m) => [m.key, m]));
  const jobOf = (key: string): Job | undefined => a.jobs.get(key);
  const wordsOf = (key: string): string => { const j = jobOf(key); return j ? j.info.title || j.t.words : by.get(key)?.words ?? ''; };
  /** The same with no marks showing: where the words stand by themselves. */
  const saidOf = (key: string): string => plainText(wordsOf(key));
  const toneOf = (key: string, iso: string): Tone => (missed.has(key) ? 'miss' : (by.get(key)?.due ?? '9') < today ? 'was' : laid.startBy.get(key) === iso ? 'soon' : 'ok');
  const week = laid.days.slice(0, 7);
  const end = week.at(-1)!.iso;
  const starts = [...laid.startBy].filter(([key, iso]) => { const w = by.get(key); return !!w?.due && w.due >= today && iso <= end && !missed.has(key); }).sort((x, y) => x[1].localeCompare(y[1])).map(([key]) => key);
  const lates = a.work.filter((w) => w.due && w.due < today).map((w) => w.key).sort((x, y) => (laid.lands.get(x) ?? '9').localeCompare(laid.lands.get(y) ?? '9'));
  const used = week.reduce((n, d) => n + d.used, 0);
  const room = week.reduce((n, d) => n + d.min, 0);

  // ── Changing it ──
  const doOn = (j: Job, iso: string) => void api.change([j.t], () => ({ planned: iso }), () => `Planned for ${midDay(soonDay(iso, today))}.`);
  const dayMenu = (j: Job): MenuItem[] => laid.days.filter((d) => !d.off).slice(0, 8).map((d) => ({ label: longDay(d.iso, today), hint: d.used >= d.min ? 'Full' : `${howLong(d.min - d.used)} free`, checked: j.t.scheduled === d.iso, run: () => doOn(j, d.iso) }));
  const menuOf = (j: Job): MenuItem[] => [
    { label: 'Do it on', icon: 'calendar', disabled: !api.canEdit || j.t.reminder, submenu: dayMenu(j) },
    ...(j.t.scheduled ? [{ label: 'Let it fall where it fits', icon: 'refresh' as const, disabled: !api.canEdit, run: () => void api.change([j.t], () => ({ planned: null }), () => 'It falls where there is room for it.') }] : []),
    { separator: true },
    ...api.menu(j),
  ];
  const long = (j: Job, e: MouseEvent<HTMLElement>) => openMenu(e.currentTarget, LENGTHS.map((m) => ({ label: minutesWords(m), checked: j.t.length === m, disabled: !api.canEdit, run: () => void window.nv.tasks.plan(j.t.path, j.t.line, j.t.text, 'length', m).then((r) => (toast(r.words), api.reload()), showError) })));
  const dropOn = (iso: string, e: DragEvent) => {
    const from = readTaskDrag(e.dataTransfer);
    const t = from && findCardTask(api.data?.tasks ?? [], from);
    const j = t && !t.done ? jobOf(t.key) : undefined;
    if (j) doOn(j, iso);
  };
  const step = (key: string, side: 1 | -1) => {
    const at = laid.days.findIndex((d) => d.of.some((b) => b.key === key));
    const j = jobOf(key);
    for (let i = at + side; j && i >= 0 && i < laid.days.length; i += side) if (!laid.days[i].off) return doOn(j, laid.days[i].iso);
  };
  const keep = () => keepPlan(api, a, end, undefined, (n) => `${plural(n, 'task')} planned for the coming week.`);

  // ── A row ──
  const row = (key: string, bit?: Bit, on?: string) => {
    const j = jobOf(key);
    if (!j) return null;
    const { t } = j;
    const done = api.ticked.get(t.key) ?? t.done;
    const start = laid.startBy.get(key);
    const due = by.get(key)?.due;
    const miss = missed.get(key);
    const take = a.takes.get(key);
    const why = bit && bit.why.is !== 'due' && bit.why.is !== 'late' ? whyWords(bit.why, today) : '';
    return (
      <Row
        key={`${key}${bit?.part?.[0] ?? ''}`}
        name={<TaskWords shown={wordsOf(key)} written={t.words} from={t.path} />}
        facts={[why && <span key="why" data-tone={bit!.why.is === 'last' ? 'warn' : undefined}>{why}</span>, bit?.part && <span key="part">Part {bit.part[0]} of {bit.part[1]}</span>, !on && laid.lands.get(key) && <span key="on">Done {midDay(soonDay(laid.lands.get(key)!, today))}</span>, ...jobFacts(j, whereWords(j)).filter((f) => !(f && typeof f === 'object' && 'key' in f && f.key === 'long'))].filter(Boolean)}
        done={done}
        tick={<Tick on={done} name={`${done ? 'Not done' : 'Done'}: ${wordsOf(key)}`} disabled={!api.canEdit} onChange={(x) => api.tick(t, x)} />}
        onOpen={(e) => A.openAtLine(t.path, t.line, A.whereOf(e))}
        drag={api.canEdit && !t.reminder ? (e) => liftJob(e, j) : undefined}
        cells={
          <>
            <Cell end><button type="button" className="g-press ah-long" data-guess={take?.from !== 'said' || undefined} aria-haspopup="menu" title={take?.from === 'said' ? 'How long it takes' : take?.from === 'learned' ? 'What such things have taken you. Press to say how long' : 'A guess, from what it is. Press to say how long'} onClick={(e) => long(j, e)}>{howLong(bit?.min ?? take?.min ?? 30)}</button></Cell>
            <Cell end late={!!miss || (!!start && start <= today && !!due && due >= today)}>{miss ? `Due ${midDay(soonDay(miss.due, today))}` : due && due < today ? whyWords({ is: 'late', days: daysApart(due, today) }, today) : due === today ? 'Due today' : start && due ? (start <= today ? 'Start today' : `Start by ${midDay(soonDay(start, today))}`) : due ? `Due ${soonDay(due, today)}` : ''}</Cell>
          </>
        }
        menu={() => menuOf(j)}
        data={{ 'data-key': t.key }}
      />
    );
  };
  const dayPart = (d: LaidDay) => {
    const spare = d.min - d.used;
    const fill = roomFor(a.loose, spare, day ? 5 : 1);
    if (d.off && !d.of.length && !day) return null;
    return (
      <section key={d.iso} className="ah-one">
        <header>
          <h3>{soonDay(d.iso, today)}</h3>
          <span>{d.off ? d.off : d.min ? `${howLong(d.used)} of ${howLong(d.min)}${d.booked ? `, around ${howLong(d.booked)} of meetings` : ''}` : 'No time left'}{d.iso === today && a.like?.n ? <span title={alikeFrom(a.like)}>. {alikeSays(a.like).replace(/\.$/, '')}</span> : null}</span>
        </header>
        {d.of.length > 0 && <Ledger name={longDay(d.iso, today)} cols={COLS} bare short>{d.of.map((b) => row(b.key, b, d.iso))}</Ledger>}
        {!d.off && fill.length > 0 && spare >= 15 && (
          <div className="ah-spare">
            <p>{d.of.length ? `${howLong(spare)} to spare. ` : 'Nothing has to be done. '}There is room for {fill.length === 1 ? 'this:' : 'one of these:'}</p>
            {fill.map((w) => <button key={w.key} type="button" className="g-press" disabled={!api.canEdit} title="Plan it for this day" onClick={() => { const j = jobOf(w.key); if (j) doOn(j, d.iso); }}>{saidOf(w.key)}</button>)}
          </div>
        )}
      </section>
    );
  };

  const sums = [
    { id: 'week', n: used ? howLong(used) : 0, label: 'to do in the next seven days' },
    { id: 'room', n: room ? howLong(room) : 0, label: 'to do it in', title: a.saidHours ? 'From the hours you set' : a.usual.tasks === null ? 'From three hours a day, until there is enough finished work to go by' : `From what you finished in the last eight weeks, on ${plural(a.usual.days, 'day')}` },
    { id: 'start', n: starts.length, label: 'to start this week or be late', tone: 'soon' },
    { id: 'miss', n: laid.misses.length, label: 'won’t be done in time', tone: 'late' },
    ...(lates.length ? [{ id: 'late', n: lates.length, label: 'late already' }] : []),
    ...(a.stuck.length ? [{ id: 'stuck', n: a.stuck.length, label: 'waiting on somebody' }] : []),
  ] as Sum<Which>[];
  const press = (id: Which) => {
    setDay('');
    if (id === 'room') return hours(document.querySelector<HTMLElement>('.d-sheet[data-front] .ah-hours'));
    setWhich(which === id || id === 'week' ? null : id);
  };
  const { ways } = a;
  const hoursMenu = (): MenuItem[] => [
    { heading: 'Time for tasks, each day' },
    { label: 'What I usually get done', hint: howLong(a.usual.day), checked: !a.saidHours, run: () => say({ day: undefined }) },
    ...[1, 2, 3, 4, 5, 6, 7, 8].map((h) => ({ label: plural(h, 'hour'), checked: a.saidHours && ways.day === h * 60, run: () => say({ day: h * 60 }) })),
    { separator: true },
    { label: 'Days you work', icon: 'calendar', submenu: [1, 2, 3, 4, 5, 6, 0].map((d) => ({ label: WEEKDAYS[d], checked: ways.works.includes(d), run: () => say({ works: ways.works.includes(d) ? ways.works.filter((x) => x !== d) : [...ways.works, d].sort() }) })) },
  ];
  const hours = (at: HTMLElement | null) => at && openMenu(at, hoursMenu());
  const one = day ? laid.days.find((d) => d.iso === day) : undefined;
  const list = which === 'start' ? starts : which === 'miss' ? laid.misses.map((m) => m.key) : which === 'late' ? lates : null;
  const names: Record<string, string> = { start: 'To start this week', miss: 'Won’t be done in time', late: 'Late already, and when each fits' };
  const nothing = !a.work.length;
  const loose = nothing ? (api.jobs ?? []).filter((j) => !j.t.done && isMine(j) && j.info.group === 'none') : [];

  return (
    <div className="ah" onKeyDown={onKeyDown}>
      <SheetPage
        tab={tab}
        room="wide"
        title="Ahead"
        lede={aheadSays({ laid, by, today })}
        acts={
          <>
            <Btn kind="quiet" onClick={() => A.openSingle('away', 'current')}>Going away</Btn>
            <Pick className="ah-hours" name="How much time you have" menu={hoursMenu}>{`About ${howLong(ways.day)} a day`}</Pick>
            {!nothing && <Btn kind="main" disabled={!api.canEdit} title="Plans each of these for the day it stands on. The days they are due stay" onClick={keep}>Keep this week</Btn>}
          </>
        }
        menu={() => [
          { label: 'All tasks', icon: 'task', run: () => A.openTasks() },
          { label: 'Timeline', icon: 'timeline', run: () => A.openTimeline() },
        ]}
      >
        {nothing && loose.length > 0 ? (
          <Part name="Waiting for a day" count={loose.length} acts={<Btn kind="quiet" onClick={(e) => A.openTasks(A.whereOf(e), { when: 'none' })}>See them in Tasks</Btn>}>
            <Rows name="Waiting for a day">
              {loose.slice(0, 14).map((j) => <Row key={j.t.key} name={j.info.title || j.t.words} facts={[<span key="w">{whereWords(j)}</span>]} always acts={api.canEdit && <Btn aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, dayMenu(j))}>Give it a day</Btn>} onOpen={(e) => A.openAtLine(j.t.path, j.t.line, A.whereOf(e))} />)}
            </Rows>
          </Part>
        ) : nothing ? <None title="Nothing has a day on it yet" act={<Btn kind="main" onClick={() => A.openTasks()}>Open Tasks</Btn>}>Give a task a day, and this page lays the weeks out around it: what fits, what doesn’t, and the last day each can be started.</None> : (
          <>
            <Tally name="The weeks in numbers" value={which ?? ('' as Which)} onChange={press} of={sums} />
            <Road
              of={laid.days}
              booked={booked}
              flags={flags as Flag[]}
              today={today}
              value={day}
              wordsOf={saidOf}
              toneOf={toneOf}
              onPick={(iso) => (setWhich(null), setDay(day === iso ? '' : iso))}
              onOpenFlag={(id) => { const f = flags.find((x) => x.id === id); if (f) void A.openPath(f.project); }}
              onLift={api.canEdit ? (key, e) => { const j = jobOf(key); if (j) liftJob(e, j); } : undefined}
              onDrop={api.canEdit ? dropOn : undefined}
              onStep={api.canEdit ? step : undefined}
              takes={(e) => e.dataTransfer.types.includes(TASK_CARD_MIME)}
            />
            <p className="ah-key"><span data-tone="ok">In good time</span><span data-tone="soon">The last day to start it</span>{laid.misses.length > 0 && <span data-tone="miss">Won’t be done in time</span>}{lates.length > 0 && <span data-tone="was">Late already</span>}<span data-tone="booked">Meetings</span></p>
            <div className="ah-spread">
              <div>
                {which === 'stuck' ? (
                  <Part name="Waiting on somebody" count={a.stuck.length}>
                    <Rows name="Waiting on somebody">{a.stuck.map((s) => { const j = jobOf(s.key); return j && <Row key={s.key} name={wordsOf(s.key)} facts={[<span key="w">{whereWords(j)}</span>]} aside={`On ${s.on}`} onOpen={(e) => A.openAtLine(j.t.path, j.t.line, A.whereOf(e))} menu={() => api.menu(j)} />; })}</Rows>
                  </Part>
                ) : list ? (
                  <Part name={names[which!]} count={list.length} acts={which === 'late' && <Btn kind="quiet" disabled={!api.canEdit} onClick={() => keepPlan(api, a, laid.days.at(-1)!.iso, new Set(lates), (n) => `${plural(n, 'late task')} ${n === 1 ? 'has' : 'have'} a day with room for ${n === 1 ? 'it' : 'them'}.`)}>Give each its day</Btn>}>
                    <Ledger name={names[which!]} cols={COLS} bare short>{list.map((k) => row(k))}</Ledger>
                  </Part>
                ) : one ? <Part name={longDay(one.iso, today)}><div className="ah-days">{dayPart(one)}</div></Part> : <Part name="The next seven days"><div className="ah-days">{week.map(dayPart)}</div></Part>}
              </div>
              <div>
                {which !== 'miss' && laid.misses.length > 0 && (
                  <Part name="To decide" count={laid.misses.length}>
                    <Rows name="Won’t be done in time">
                      {laid.misses.slice(0, 6).map((m) => {
                        const j = jobOf(m.key);
                        return j && (
                          <Row
                            key={m.key}
                            name={wordsOf(m.key)}
                            facts={[<span key="due" data-tone="late">Due {midDay(soonDay(m.due, today))}</span>, <span key="on">{m.lands ? `Done ${midDay(soonDay(m.lands, today))} at this pace` : 'No room for it in these six weeks'}</span>]}
                            always
                            acts={<Btn aria-haspopup="menu" onClick={(e) => openMenu(e.currentTarget, [
                              ...(early.whoFor(j) ? [{ label: `Tell ${early.whoFor(j)}`, icon: 'send' as const, run: () => early.write({ j, who: early.whoFor(j)!, due: m.due, lands: m.lands }) }] : []),
                              ...(m.lands ? [{ label: `Move its day to ${midDay(soonDay(m.lands, today))}`, icon: 'calendar' as const, run: () => api.setDue([j.t], m.lands) }] : []),
                              { label: 'Do it on', icon: 'sun', submenu: dayMenu(j) },
                              { label: 'Give it to somebody', icon: 'person', submenu: api.whoMenu([j]) },
                              { label: 'Leave it for some day', icon: 'close', run: () => void window.nv.tasks.plan(j.t.path, j.t.line, j.t.text, 'someday', true).then((r) => (toast(r.words), api.reload()), showError) },
                            ])}>Decide</Btn>}
                            onOpen={(e) => A.openAtLine(j.t.path, j.t.line, A.whereOf(e))}
                          />
                        );
                      })}
                    </Rows>
                    {laid.misses.length > 6 && <Btn kind="quiet" className="d-rows-more" onClick={() => press('miss')}>All {laid.misses.length}</Btn>}
                  </Part>
                )}
                {flags.length > 0 && (
                  <Part name="Days to come" count={flags.length}>
                    <Rows name="Days to come">
                      {flags.slice(0, 9).map((f) => {
                        // Null: some of it has no room in the six weeks. '' : nothing of it is left to do.
                        const hand = f.end && f.left > 0 ? (f.last === null ? -1 : daysApart(f.last, f.iso)) : null;
                        return <Row key={f.id} name={f.name} facts={[f.name.startsWith(f.projectName) ? null : <span key="p">{f.projectName}</span>, f.end && f.left > 0 && <span key="l">{plural(f.left, 'thing')} left for you</span>, hand !== null && <span key="h" data-tone={hand < 0 ? 'late' : hand < 3 ? 'warn' : undefined}>{f.last === null ? 'More than there is room for' : hand < 0 ? `${plural(-hand, 'day')} too late at this pace` : hand === 0 ? 'Done on the very day' : `${plural(hand, 'day')} in hand`}</span>, f.sure && <span key="s" title={f.why} data-tone={f.sure === 'doubtful' ? 'warn' : undefined}>{upper(f.sure)}</span>].filter(Boolean)} say={f.sure === 'doubtful' ? f.why : undefined} aside={soonDay(f.iso, today)} onOpen={(e) => void A.openPath(f.project, { where: A.whereOf(e) })} />;
                      })}
                    </Rows>
                  </Part>
                )}
              </div>
            </div>
            {early.slip}
            <Keys of={[['←  →', 'day to day'], ['↑  ↓', 'what is on it'], ['Alt ←  →', 'move it a day'], ['Ctrl Z', 'take it back']]} />
          </>
        )}
      </SheetPage>
    </div>
  );
}
