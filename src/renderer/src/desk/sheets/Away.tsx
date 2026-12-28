// Going away: the days somebody is gone, what falls in them, and what is best done about each: before they go, given to
// somebody on the same thing, or once they are back. Nothing is changed until it is put in place; then it is one step with
// one Undo. The note for the others is written when it is asked for, out of the same page.

import { useMemo, useState } from 'react';
import { handNote, planAway, spanWords, type AwayItem, type AwayTask, type Fate } from '../../../../shared/away';
import { soonDay } from '../../../../shared/ahead';
import { howLong } from '../../../../shared/day-hours';
import { holidayOn } from '../../../../shared/holidays';
import { addDays, dateOf, daysApart, midDay } from '../../../../shared/hub';
import { plainText } from '../../../../shared/plain-text';
import { isoDay, readDay, todayDay } from '../../../../shared/timeline';
import { plural } from '../../../../shared/words';
import type { MenuItem } from '../../components/Menu';
import * as A from '../../state/actions';
import { prefs, showError, toast } from '../../state/store';
import { Tally } from '../kit/figures';
import { Btn, None, Part, Pick, Row, Rows, SheetPage, Wait } from '../kit/parts';
import type { SheetProps } from '../sheet';
import { AHEAD_DAYS, say, useAhead, useSaid } from '../work/ahead';
import { useJobs, useUndoKey, type Job } from '../work/jobs';
import { whoHas } from './projects/Band';
import { useEntries } from './timeline/Many';

const NAMES: Record<Fate, string> = { before: 'Before you go', give: 'Given to somebody', after: 'Once you are back', leave: 'Left as they are' };
const FATES: readonly Fate[] = ['before', 'give', 'after', 'leave'];
interface Chosen {
  is: Fate;
  to?: string;
}

export function AwaySheet({ tab, focused }: SheetProps) {
  const api = useJobs();
  const a = useAhead(api);
  const told = useSaid();
  const onKeyDown = useUndoKey(focused);
  const now = isoDay(todayDay());
  const kept = (told.away ?? []).filter((x) => x.to >= now).sort((x, y) => x.from.localeCompare(y.from))[0];
  const [span, setSpan] = useState(() => kept ?? { from: addDays(now, 7), to: addDays(now, 13), what: '' });
  const [chosen, setChosen] = useState<ReadonlyMap<string, Chosen>>(new Map());
  const { rows: projects } = useEntries(todayDay());
  const { from, to } = span;
  const set = (patch: Partial<typeof span>) => {
    const next = { ...span, ...patch };
    // The last day follows when the first is put after it.
    if (next.to < next.from) next.to = patch.from ? addDays(next.from, daysApart(from, to)) : next.from;
    if (patch.from || patch.to) setChosen(new Map());
    setSpan(next);
  };

  const tasks = useMemo(() => {
    const out = new Map<string, AwayTask>();
    for (const j of api.jobs ?? []) {
      const { t } = j;
      if ((api.ticked.get(t.key) ?? t.done) || t.someday || t.reminder) continue;
      out.set(t.key, { key: t.key, words: plainText(j.info.title || t.words), project: t.project, projectName: t.projectName, title: A.titleOf(t.path), who: whoHas(plainText(j.who || '')), due: t.due, planned: t.scheduled, time: t.time });
    }
    return out;
  }, [api.jobs, api.ticked]);
  const plan = useMemo(() => {
    if (!a) return null;
    const works = a.ways.works;
    return planAway({ from, to, tasks: [...tasks.values()], work: a.work, rooms: a.rooms, startBy: a.laid.startBy, holds: a.laid.holds, off: (iso) => !works.includes(dateOf(iso).getDay()) || !!holidayOn(readDay(iso)!) });
  }, [a, tasks, from, to]);

  if (!a || !plan) return <SheetPage tab={tab} title="Going away"><Wait lines={6} name="Looking at those days" /></SheetPage>;
  const { today } = a;
  const on = (iso: string) => midDay(soonDay(iso, today));
  const jobOf = (key: string): Job | undefined => a.jobs.get(key);
  const fateOf = (i: AwayItem): Chosen & { day?: string } => {
    const c = chosen.get(i.key);
    const is = c?.is ?? i.fate;
    return { is, ...(is === 'give' && { to: c?.to ?? i.to[0] }), ...(is === 'before' && { day: i.before ?? undefined }), ...(is === 'after' && { day: i.after }) };
  };
  const meetings = a.meetings.filter((m) => !m.over && m.day >= from && m.day <= to);
  const dates = (projects ?? []).flatMap((p) => (p.done ? [] : p.marks.filter((m) => (m.kind === 'date' || m.kind === 'due') && !m.done).map((m) => ({ iso: isoDay(m.day), name: m.kind === 'due' ? `${p.name} is due` : plainText(m.words), project: p.name, path: p.path }))))
    .filter((d) => d.iso >= from && d.iso <= to).sort((x, y) => x.iso.localeCompare(y.iso));
  const groups = FATES.map((f) => ({ f, of: plan.mine.filter((i) => fateOf(i).is === f) })).filter((g) => g.of.length);
  const settled = !!kept && kept.from === from && kept.to === to;
  const everybody = [...new Set([...tasks.values()].map((t) => t.who).filter(Boolean))].sort();

  const menu = (i: AwayItem): MenuItem[] => {
    const f = fateOf(i);
    const choose = (c: Chosen) => () => setChosen((was) => new Map(was).set(i.key, c));
    return [
      { label: i.before ? `Before you go, ${on(i.before)}` : 'Before you go', hint: i.before ? undefined : 'No room', disabled: !i.before, checked: f.is === 'before', run: choose({ is: 'before' }) },
      { label: `Once you are back, ${on(i.after)}`, checked: f.is === 'after', run: choose({ is: 'after' }) },
      { separator: true },
      ...i.to.map((who) => ({ label: `Give it to ${who}`, checked: f.is === 'give' && f.to === who, run: choose({ is: 'give', to: who }) })),
      ...(everybody.some((w) => !i.to.includes(w)) ? [{ label: i.to.length ? 'Give it to somebody else' : 'Give it to', submenu: everybody.filter((w) => !i.to.includes(w)).slice(0, 30).map((who) => ({ label: who, checked: f.is === 'give' && f.to === who, run: choose({ is: 'give', to: who }) })) }] : []),
      { separator: true },
      { label: 'Leave it as it is', checked: f.is === 'leave', run: choose({ is: 'leave' }) },
    ];
  };
  const goes = (i: AwayItem): string => {
    const f = fateOf(i);
    return f.is === 'give' ? `To ${f.to}` : f.is === 'leave' ? 'As it is' : on(f.day!);
  };

  const keepDays = () => say({ away: [...(told.away ?? []).filter((x) => x.to < from || x.from > to), { from, to, ...(span.what?.trim() && { what: span.what.trim() }) }] });
  const put = () => {
    const what = new Map(plan.mine.map((i) => [i.key, fateOf(i)]));
    const list = plan.mine.flatMap((i) => { const t = jobOf(i.key)?.t; return t && what.get(i.key)!.is !== 'leave' ? [t] : []; });
    keepDays();
    if (!list.length) return toast(`You are down as away ${spanWords(from, to)}.`);
    void api.change(list, (t) => { const f = what.get(t.key)!; return f.is === 'give' ? { who: f.to! } : f.is === 'before' ? { planned: f.day! } : { due: f.day!, planned: null }; }, (n) => `${plural(n, 'task')} put in place, and you are down as away ${spanWords(from, to)}.`);
  };
  const write = async () => {
    const n = handNote({ from, to, what: span.what?.trim(), plan, tasks, fate: fateOf, dates, meetings: meetings.map((m) => ({ iso: m.day, name: m.name })) });
    try {
      const path = await window.nv.files.create(prefs().newNoteFolder, n.title, '.md', n.text);
      A.openPath(path);
      toast('Written from this page. Read it through before you send it.');
    } catch (e) {
      showError(e);
    }
  };
  const rowOf = (key: string, aside: string) => {
    const t = tasks.get(key)!;
    const j = jobOf(key);
    return <Row key={key} name={t.words} facts={t.projectName ?? t.title} aside={aside} onOpen={j && ((e) => A.openAtLine(j.t.path, j.t.line, A.whereOf(e)))} />;
  };
  const why = (i: AwayItem): string => {
    const t = tasks.get(i.key)!;
    return i.why === 'due' ? `Due ${on(t.due!)}${t.time ? `, ${t.time}` : ''}` : i.why === 'planned' ? `Planned for ${on(t.planned!)}` : `Due ${on(t.due!)}, soon after`;
  };
  const free = a.rooms.filter((r) => r.iso < from).reduce((n, r) => n + r.min, 0);
  const booked = a.laid.days.filter((d) => d.iso < from).reduce((n, d) => n + d.used, 0);
  const far = from > addDays(today, AHEAD_DAYS - 1);
  const nothing = !plan.mine.length && !plan.theirs.length && !dates.length && !meetings.length;
  return (
    <div onKeyDown={onKeyDown}>
      <SheetPage
        tab={tab}
        room="wide"
        title="Going away"
        lede={`${plural(plan.days, 'day')}, and back on ${on(plan.back)}.${nothing ? ' Nothing falls in them.' : ''}`}
        acts={
          <>
            {!nothing && <Btn kind="quiet" onClick={() => void write()}>Write the note for the others</Btn>}
            <Btn kind="main" disabled={!api.canEdit} title="Plans, gives and moves these as they stand here, and keeps the days free of work" onClick={put}>{settled && !plan.mine.some((i) => fateOf(i).is !== 'leave') ? 'Keep these days' : 'Put these in place'}</Btn>
          </>
        }
        menu={() => [
          { label: 'The weeks ahead', icon: 'calendar', run: () => A.openSingle('ahead', 'current') },
          ...(kept ? [{ label: 'You aren’t going after all', icon: 'close' as const, run: () => (say({ away: (told.away ?? []).filter((x) => x !== kept) }), toast('Those days are working days again. What was moved stays where it is.')) }] : []),
        ]}
      >
        <div className="aw-days">
          <label>First day gone<input type="date" className="d-box" value={from} min={today} onChange={(e) => e.target.value && set({ from: e.target.value })} /></label>
          <label>Last day gone<input type="date" className="d-box" value={to} min={from} onChange={(e) => e.target.value && set({ to: e.target.value })} /></label>
          <label>What for, if you like<input className="d-box" value={span.what ?? ''} placeholder="A week in Perth" onChange={(e) => set({ what: e.target.value })} /></label>
        </div>
        {nothing ? <None title="Nothing falls in those days">Keep them, and the weeks ahead are laid out around them.</None> : (
          <>
            <Tally name="What falls in them" value={'' as Fate} onChange={(f) => document.querySelector(`.d-sheet[data-front] [data-fate="${f}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' })} of={FATES.map((f) => ({ id: f, n: plan.mine.filter((i) => fateOf(i).is === f).length, label: { before: 'before you go', give: 'given to somebody', after: 'once you are back', leave: 'left as they are' }[f] }))} />
            <div className="d-spread" data-lead>
              <div>
                {!far && plan.mine.length > 0 && <p className="aw-room">{free - booked < 30 ? `The days before you go are full: ${howLong(booked)} of work in ${howLong(free)}. What is given away or moved here is what won’t fit.` : `There are about ${howLong(free - booked)} left before you go, after what is already due.`}</p>}
                {groups.map(({ f, of }) => (
                  <div key={f} data-fate={f}>
                    <Part name={NAMES[f]} count={of.length}>
                      <Rows name={NAMES[f]}>
                        {of.map((i) => {
                          const j = jobOf(i.key);
                          const t = tasks.get(i.key)!;
                          const holds = a.laid.holds.get(i.key) ?? 0;
                          return <Row key={i.key} name={t.words} facts={<><span>{why(i)}</span>{(t.projectName ?? t.title) && <span>{t.projectName ?? t.title}</span>}{holds > 0 && <span>{holds === 1 ? 'Something waits on it' : `${holds} things wait on it`}</span>}</>} always acts={<Pick name="What becomes of it" menu={() => menu(i)}>{goes(i)}</Pick>} onOpen={j && ((e) => A.openAtLine(j.t.path, j.t.line, A.whereOf(e)))} />;
                        })}
                      </Rows>
                    </Part>
                  </div>
                ))}
                {!plan.mine.length && <Part name="Yours"><p className="d-said">{plan.ready.length ? 'All of yours is settled.' : 'Nothing of yours falls in those days.'}</p></Part>}
              </div>
              <div>
                {plan.ready.length > 0 && <Part name="Settled for before you go" count={plan.ready.length}><Rows name="Settled for before you go">{plan.ready.map((k) => rowOf(k, soonDay(tasks.get(k)!.planned!, today)))}</Rows></Part>}
                {plan.theirs.length > 0 && <Part name="Coming in from others" count={plan.theirs.length}><Rows name="Coming in from others">{plan.theirs.map((k) => rowOf(k, `${tasks.get(k)!.who}, ${on(tasks.get(k)!.due!)}`))}</Rows></Part>}
                {dates.length > 0 && <Part name="Dates in it" count={dates.length}><Rows name="Dates in it">{dates.map((d) => <Row key={`${d.path}${d.iso}${d.name}`} name={d.name} facts={d.project} aside={soonDay(d.iso, today)} onOpen={(e) => A.openPath(d.path, { where: A.whereOf(e) })} />)}</Rows></Part>}
                {meetings.length > 0 && <Part name="Meetings you will miss" count={meetings.length}><Rows name="Meetings you will miss">{meetings.map((m, i) => <Row key={`${m.day}${m.name}${i}`} name={m.name} aside={soonDay(m.day, today)} />)}</Rows></Part>}
              </div>
            </div>
          </>
        )}
      </SheetPage>
    </div>
  );
}
