// Family opens on who is where, day by day, with each person beside it.

import { Fragment, useRef, useState, type KeyboardEvent } from 'react';
import { clashes, doesSay } from '../../../../../../shared/duties';
import { ageOn, daysFrom, forPerson, nextBirthday, type Happening, type Member } from '../../../../../../shared/family';
import { addDays, timeWords, todayIso } from '../../../../../../shared/health';
import * as A from '../../../../state/actions';
import { openModule, usePartOn } from '../../../../state/modules';
import { showError, toast, useApp } from '../../../../state/store';
import { dayShort as dayFig, Ways, Who } from '../../../kit/figures';
import { Numbers, PackStart } from '../../../kit/pack';
import { Btn, Part, Pick, Row, Rows, Tool, Word } from '../../../kit/parts';
import { briefly } from '../../../kit/words';
import { DayLine } from '../dayline';
import { cap } from '../../today/Line';
import { many } from '../../today/say';
import { keep, kept } from '../../view/book';
import { Ledger } from '../ledger';
import { dayLong, dayShort, whenSaid } from '../self/days';
import { AlbumPrints } from './Albums';
import { Everyone } from './Everyone';
import { albumForm, eventForm, memberForm, milestoneForm } from './forms';
import { moveTo, onDay, Seven } from './Seven';
import { AddTo, FamilySheet, Names, papersOf, same, type FamilyProps } from './Sheet';
import { did, F, openMember, openPhotosOf } from './useFamily';

/** Something on a day, changed by pressing it. */
function OnDay({ h, state, day }: { h: Happening; state: FamilyProps['state']; day?: string }) {
  const canEdit = useApp((s) => s.canEdit);
  const { change, menu } = canEdit ? onDay(h, state, todayIso()) : {};
  const weekly = h.kind === 'activity' ? state.calendar.activities.find((x) => x.row === h.row) : undefined;
  return (
    <Row
      name={h.what || 'Something'}
      facts={h.kind !== 'birthday' && (h.who.length > 0 || h.where) && <>{h.who.length > 0 && <span><Names of={h.who} state={state} /></span>}{h.where && <span>{h.where}</span>}{weekly && day && <span>Every week</span>}</>}
      aside={[!day && (weekly?.dayWords || dayLong(h.day).split(' ')[0]), h.time && timeWords(h.time)].filter(Boolean).join(', ') || undefined}
      onOpen={change}
      menu={menu}
    />
  );
}

/** The next seven days as seven letters, those with something on in ink. */
function OnWhich({ days, name }: { days: { day: string; items: Happening[] }[]; name: string }) {
  const on = days.filter((d) => forPerson(d.items, name).length);
  return <span className="fm-which" role="img" aria-label={on.length ? on.map((d) => dayLong(d.day).split(' ')[0]).join(', ') : 'Nothing this week'}>{days.map((d) => <i key={d.day} data-on={on.includes(d) || undefined}>{dayLong(d.day).slice(0, 1)}</i>)}</span>;
}

export function WeekPage({ tab, state, mem }: FamilyProps) {
  const canEdit = useApp((s) => s.canEdit);
  const calendar = usePartOn('family', 'calendar');
  const albums = usePartOn('family', 'albums');
  const onThisDay = usePartOn('family', 'onthisday') && albums;
  const today = todayIso();
  const [from, setFrom] = useState(today);
  const [who, setWho] = useState('');
  const [way, setWay] = useState<'days' | 'list' | 'people'>(() => kept('nv-family-way', 'days'));
  const table = useRef<HTMLDivElement>(null);
  const week = daysFrom(state.calendar, state.members, from, 7);
  const days = who ? week.map((d) => ({ ...d, items: forPerson(d.items, who) })) : week;
  const on = (name?: string) => week.reduce((n, d) => n + (name ? forPerson(d.items, name) : d.items).length, 0);
  const ahead = daysFrom(state.calendar, state.members, today, 60);
  const now = ahead[0]?.items ?? [];
  const next = ahead.slice(1).find((d) => d.items.length);
  const said = (h: Happening, on = '') => `${briefly(h.what, 64) || 'Something'}${on && `, ${on}`}${h.time ? ` at ${timeWords(h.time)}` : ''}`;
  // What can't both be so in the days shown is said first, and opens the line that says it.
  const clash = calendar ? clashes(state.calendar, state.members, state.duties, week.map((d) => d.day)) : [];
  const openClash = (c: (typeof clash)[number]) => (c.from ? void A.openAtLine(c.from.path, c.from.line) : (setWay('people'), keep('nv-family-way', 'people')));
  const span = `${dayFig(week[0].day)} to ${dayFig(week[6].day)}`;
  const print = async () => {
    try {
      const saved = await (await import('../../dashboard/paper')).printPage(table.current!, `Everyone’s week, ${span}`, clash.map((c) => c.words).join(' '));
      if (saved) toast(`Saved ${saved.split(/[\\/]/).pop()}.`, { label: 'Show it', run: () => void window.nv.exports.reveal(saved) });
    } catch (e) {
      showError(e);
    }
  };
  const comes = [
    now.length ? `${cap(now.slice(0, 2).map((h) => said(h)).join(', and '))}${now.length > 2 ? `, with ${many(now.length - 2)} more,` : ''} today.` : 'Nothing is on today.',
    next && `${now.length ? 'Then' : 'Next is'} ${said(next.items[0], next.day <= addDays(today, 6) && next.day > addDays(today, 1) ? dayLong(next.day).split(' ')[0] : whenSaid(next.day))}.`,
  ].filter(Boolean).join(' ');
  const lede = clash.length ? <>{clash.slice(0, 3).map((c) => <Fragment key={c.words}><Word plain onClick={() => openClash(c)}>{c.words}</Word> </Fragment>)}{comes}</> : comes;

  if (!state.members.length && !state.calendar.events.length && !state.calendar.activities.length && !state.calendar.milestones.length && !mem?.albums.length)
    return (
      <FamilySheet tab={tab} state={state}>
        <PackStart
          id="family"
          title="Who is where, and what is worth keeping"
          line="Add each person once, then put things on the week. Documents, milestones and photos go with them."
          starters={[
            { title: 'Add someone', line: 'A name, and what they are to you.', run: () => memberForm(state) },
            { title: 'Put something on the week', line: 'School, sport, a party: on its day, for who.', run: () => eventForm(state) },
            { title: 'Keep a milestone', line: 'A first, an award or a big moment.', run: () => milestoneForm(state) },
            ...(albums ? [{ title: 'Make an album', line: 'For an event, a trip, a person or a year.', run: () => albumForm(mem) }] : []),
          ]}
        />
      </FamilySheet>
    );

  // Each day's own list walks itself; from its end the arrows go on to the next day.
  const walk = (e: KeyboardEvent<HTMLElement>) => {
    const by = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (!by || e.defaultPrevented) return;
    const all = [...e.currentTarget.querySelectorAll<HTMLElement>('.d-row-main:is(button, a), .ps-day-add')];
    const to = all[all.indexOf(e.target as HTMLElement) + by];
    if (!to || !all.includes(e.target as HTMLElement)) return;
    e.preventDefault();
    to.focus();
  };
  const nextFor = (m: Member) => {
    const d = ahead.find((x) => forPerson(x.items, m.name).length);
    const h = d && forPerson(d.items, m.name)[0];
    return h && { day: d.day, words: `${briefly(h.what, 40)}, ${d.day === today ? 'today' : d.day <= addDays(today, 6) ? dayLong(d.day).split(' ')[0] : dayFig(d.day)}` };
  };
  const earned = state.rewards.filter((r) => r.earned);
  // What is further on than this week: one-off days, birthdays and milestones, on a line. Only the first can be moved.
  const [lo, hi] = [addDays(today, 7), addDays(today, 120)];
  const later = [
    ...state.calendar.events.filter((e) => e.date >= lo && e.date <= hi).map((e) => ({ id: `event:${e.row}`, iso: e.date, name: e.what || 'Something', is: 'next' as const })),
    ...state.members.flatMap((m) => { const b = nextBirthday(m.born, today); return b && b.day >= lo && b.day <= hi ? [{ id: `member:${m.path}`, iso: b.day, name: `${m.name} turns ${b.age}`, is: 'end' as const }] : []; }),
    ...state.calendar.milestones.filter((m) => m.date >= lo && m.date <= hi && m.what && m.what !== 'Birthday').map((m) => ({ id: `milestone:${m.row}`, iso: m.date, name: m.what, is: 'end' as const })),
  ];
  const openLater = (id: string) => {
    const at = id.indexOf(':');
    const key = id.slice(at + 1);
    if (id.startsWith('member:')) return openMember(key);
    if (id.startsWith('event:')) return eventForm(state, state.calendar.events.find((e) => e.row === Number(key)));
    milestoneForm(state, state.calendar.milestones.find((m) => m.row === Number(key)));
  };
  return (
    <FamilySheet
      tab={tab}
      state={state}
      lede={lede}
      menu={() => (way === 'people' && calendar && state.members.length ? [{ label: 'Print it on one page', icon: 'download', run: () => void print() }] : [])}
      acts={<AddTo state={state} mem={mem} />}
      top={
        <>
          {calendar && (
            <Numbers
              name="On this week, and for whom"
              value={who || (on() ? 'all' : undefined)}
              onChange={(id) => setWho(id === 'all' || id === who ? '' : id)}
              of={[{ id: 'all', n: on(), label: from === today ? 'on in the next seven days' : 'on that week' }, ...state.members.slice(0, 6).map((m) => ({ id: m.name, n: on(m.name), label: m.name, draw: <Who name={m.name} /> }))]}
            />
          )}
          {calendar && (
            <Part
              name={from === today ? 'The next seven days' : `The week from ${dayShort(from, today)}`}
              acts={
                <>
                  {state.members.length > 6 && <Pick name="Whose week" menu={() => [{ label: 'Everyone', checked: !who, run: () => setWho('') }, { separator: true }, ...state.members.map((m) => ({ label: m.name, checked: who === m.name, run: () => setWho(m.name) }))]}>{who || 'Everyone'}</Pick>}
                  {from !== today && <Btn kind="quiet" onClick={() => setFrom(today)}>Back to today</Btn>}
                  <Tool icon="back" name="The week before" onClick={() => setFrom(addDays(from, -7))} />
                  <Tool icon="forward" name="The week after" onClick={() => setFrom(addDays(from, 7))} />
                  <Ways of={[{ id: 'days', label: 'Side by side', icon: 'calendar' }, { id: 'list', label: 'List', icon: 'list' }, ...(state.members.length ? [{ id: 'people' as const, label: 'By person', icon: 'people' as const }] : [])]} value={way} onChange={(id) => { setWay(id); keep('nv-family-way', id); }} />
                </>
              }
            >
              {way === 'people' && state.members.length ? <Everyone days={week} state={state} today={today} only={who || undefined} page={table} /> : way !== 'list' ? <Seven days={days} state={state} today={today} only={who || undefined} /> : (
                <ol className="ps-days" aria-label="Day by day" onKeyDown={walk}>
                  {days.map((d) => (
                    <li key={d.day} data-today={d.day === today || undefined}>
                      <h4>
                        <b>{d.day === today ? 'Today' : dayLong(d.day, d.day).split(' ')[0]}</b>
                        {dayShort(d.day, d.day)}
                      </h4>
                      <div>
                        {doesSay(state.duties, d.day, who || undefined) && <p className="d-say">{doesSay(state.duties, d.day, who || undefined)}</p>}
                        {d.items.length > 0 && <Rows name={dayLong(d.day, today)}>{d.items.map((h, i) => <OnDay key={`${h.kind}${h.row ?? h.what}${i}`} h={h} state={state} day={d.day} />)}</Rows>}
                        {canEdit && <button type="button" className="ps-day-add" aria-label={`Add to ${dayLong(d.day, today)}`} onClick={() => eventForm(state, undefined, d.day)}>Add</button>}
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </Part>
          )}
          {calendar && later.length > 0 && (
            <Part name="Further on">
              <DayLine name="The weeks after this one" of={later} today={today} onOpen={openLater} onMove={canEdit ? (id, day) => { if (id.startsWith('event:')) void moveTo(state, Number(id.slice(6)), day); else toast('That one stays on its day.'); } : undefined} />
            </Part>
          )}
        </>
      }
    >
      <Part name="Everyone" count={state.members.length || undefined} acts={<Btn kind="quiet" disabled={!canEdit} onClick={() => memberForm(state)}>Add someone</Btn>}>
        {state.members.length > 0 ? (
          <Ledger
            name="Everyone"
            first="Name"
            of={state.members}
            id={(m) => m.path}
            title={(m) => m.name}
            near={(m) => m.path}
            lead={(m) => <Who name={m.name} />}
            say={(m) => <span className="pk-line">{[m.relation && !same(m.relation, m.name) && m.relation, m.born && `${ageOn(m.born, today)}`, m.school].filter(Boolean).map((f) => <span key={String(f)}>{f}</span>)}</span>}
            open={(m) => openMember(m.path)}
            cols={[
              { name: 'This week', from: 'm', under: false, w: 'max-content', cell: (m) => <OnWhich days={ahead.slice(0, 7)} name={m.name} /> },
              { name: 'Next', by: (m) => nextFor(m)?.day, cell: (m) => nextFor(m)?.words },
              { name: 'Papers', n: true, from: 'xl', under: false, by: (m) => papersOf(state, m).length || null, cell: (m) => papersOf(state, m).length || '' },
              { name: 'Birthday', n: true, from: 'l', under: 'birthday', by: (m) => nextBirthday(m.born, today)?.in, cell: (m) => { const b = nextBirthday(m.born, today); return b && (b.in <= 21 ? whenSaid(b.day) : dayFig(b.day)); } },
            ]}
            menu={(m) => [
              { label: 'Put something on their week', icon: 'calendar', disabled: !canEdit, run: () => eventForm(state, undefined, today, m.name) },
              { label: 'Keep a milestone', icon: 'flag', disabled: !canEdit, run: () => milestoneForm(state, undefined, m.name) },
              { label: `Photos of ${m.name}`, icon: 'image', disabled: !albums, run: () => openPhotosOf(m.name) },
              { separator: true },
              { label: 'Open their card', icon: 'notes', run: () => void A.openPath(m.path) },
            ]}
          />
        ) : <p className="d-said">No one is added yet. Each person’s page holds their week, documents, milestones and photos.</p>}
      </Part>
      {earned.length > 0 && (
        <Part name="To give" count={earned.length}>
          <Rows name="To give">{earned.map((r) => <Row key={r.path} name={r.earned!.reward} facts={<><span>{r.who}</span><span>{r.habit}, {r.earned!.at} days</span></>} aside={<button type="button" className="d-link" disabled={!canEdit} onClick={() => void did(F().claim(r.path, r.earned!.at), `${r.earned!.reward} is given.`)}>It’s given</button>} onOpen={() => openModule('family', 'rewards')} />)}</Rows>
        </Part>
      )}
      {onThisDay && !!mem?.onThisDay.length && <Part name="On this day"><AlbumPrints of={mem.onThisDay.slice(0, 3).map((x) => x.album)} said={(a) => { const y = mem.onThisDay.find((x) => x.album === a)!.years; return y === 1 ? 'A year ago' : `${cap(many(y))} years ago`; }} /></Part>}
    </FamilySheet>
  );
}
