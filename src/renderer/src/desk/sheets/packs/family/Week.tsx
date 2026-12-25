// Family opens on who is where, day by day, with each person beside it.

import { useState, type KeyboardEvent } from 'react';
import { ageOn, daysFrom, forPerson, nextBirthday, type Happening } from '../../../../../../shared/family';
import { addDays, timeWords, todayIso } from '../../../../../../shared/health';
import type { MenuItem } from '../../../../components/Menu';
import { openModule, usePartOn } from '../../../../state/modules';
import { useApp } from '../../../../state/store';
import { PackStart } from '../../../kit/pack';
import { Btn, Part, Pick, Row, Rows, Tool } from '../../../kit/parts';
import { cap } from '../../today/Line';
import { many } from '../../today/say';
import { dayLong, dayShort, whenSaid } from '../self/days';
import { AlbumPrints } from './Albums';
import { activityForm, albumForm, eventForm, memberForm, milestoneForm } from './forms';
import { AddTo, FamilySheet, Names, same, type FamilyProps } from './Sheet';
import { did, F, openMember } from './useFamily';

/** Something on a day, changed by pressing it. */
export function OnDay({ h, state, day }: { h: Happening; state: FamilyProps['state']; day?: string }) {
  const canEdit = useApp((s) => s.canEdit);
  const event = h.kind === 'event' ? state.calendar.events.find((x) => x.row === h.row) : undefined;
  const weekly = h.kind === 'activity' ? state.calendar.activities.find((x) => x.row === h.row) : undefined;
  const change = canEdit && (event ? () => eventForm(state, event) : weekly && (() => activityForm(state, weekly)));
  const menu = (): MenuItem[] => {
    const section = event ? 'Events' : 'Activities';
    const row = (event ?? weekly)!;
    const back: Record<string, string> = event ? { Date: event.date, Time: event.time ?? '', Who: event.who.join(', '), What: event.what, Where: event.where ?? '' } : { Who: weekly!.who.join(', '), What: weekly!.what, Day: weekly!.dayWords, Time: weekly!.time ?? '', Where: weekly!.where ?? '', Until: weekly!.until ?? '' };
    return [
      { label: 'Change it', icon: 'pencil', run: () => change && change() },
      { label: event ? 'Take it off the calendar' : 'Take it off every week', icon: 'trash', danger: true, run: () => void did(F().remove(section, row.row), `${row.what || 'It'} is off the calendar.`, () => F().add(section, back)) },
    ];
  };
  return (
    <Row
      name={h.what || 'Something'}
      facts={h.kind !== 'birthday' && (h.who.length > 0 || h.where) && <>{h.who.length > 0 && <span><Names of={h.who} state={state} /></span>}{h.where && <span>{h.where}</span>}{weekly && day && <span>Every week</span>}</>}
      aside={[!day && (weekly?.dayWords || dayLong(h.day).split(' ')[0]), h.time && timeWords(h.time)].filter(Boolean).join(', ') || undefined}
      onOpen={change || undefined}
      menu={canEdit && (event || weekly) ? menu : undefined}
    />
  );
}

export function WeekPage({ tab, state, mem }: FamilyProps) {
  const canEdit = useApp((s) => s.canEdit);
  const calendar = usePartOn('family', 'calendar');
  const albums = usePartOn('family', 'albums');
  const onThisDay = usePartOn('family', 'onthisday') && albums;
  const today = todayIso();
  const [from, setFrom] = useState(today);
  const [who, setWho] = useState('');
  const days = daysFrom(state.calendar, state.members, from, 7).map((d) => ({ ...d, items: who ? forPerson(d.items, who) : d.items }));
  const ahead = daysFrom(state.calendar, state.members, today, 60);
  const now = ahead[0]?.items ?? [];
  const next = ahead.slice(1).find((d) => d.items.length);
  const said = (h: Happening, on = '') => `${h.what || 'Something'}${on && `, ${on}`}${h.time ? ` at ${timeWords(h.time)}` : ''}`;
  const lede = [
    now.length ? `${cap(now.slice(0, 2).map((h) => said(h)).join(', and '))}${now.length > 2 ? `, with ${many(now.length - 2)} more,` : ''} today.` : 'Nothing is on today.',
    next && `${now.length ? 'Then' : 'Next is'} ${said(next.items[0], next.day <= addDays(today, 6) && next.day > addDays(today, 1) ? dayLong(next.day).split(' ')[0] : whenSaid(next.day))}.`,
  ].filter(Boolean).join(' ');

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
  const people = (
    <Part name="Everyone" count={state.members.length || undefined} acts={<Btn kind="quiet" disabled={!canEdit} onClick={() => memberForm(state)}>Add someone</Btn>}>
      <Rows name="Everyone">
        {state.members.map((m) => {
          const on = ahead.slice(0, 7).flatMap((d) => forPerson(d.items, m.name).filter((h) => h.kind !== 'birthday').map((h) => `${h.what}, ${d.day === today ? 'today' : dayLong(d.day).split(' ')[0]}`));
          const birthday = nextBirthday(m.born, today);
          return <Row key={m.path} name={m.name} say={[...new Set(on)].slice(0, 2).join('. ') || undefined} facts={[m.relation && !same(m.relation, m.name) && m.relation, m.born && `${ageOn(m.born, today)}`, m.school].filter(Boolean).map((f) => <span key={String(f)}>{f}</span>)} aside={birthday && birthday.in <= 60 ? `Birthday ${whenSaid(birthday.day)}` : undefined} onOpen={() => openMember(m.path)} />;
        })}
      </Rows>
      {!state.members.length && <p className="d-said">No one is added yet. Each person’s page holds their week, documents, milestones and photos.</p>}
    </Part>
  );
  const earned = state.rewards.filter((r) => r.earned);
  return (
    <FamilySheet tab={tab} state={state} lede={lede} acts={<AddTo state={state} mem={mem} />}>
      <div className="d-spread ps-two" data-lead>
        {calendar && (
          <Part
            name={from === today ? 'The next seven days' : `The week from ${dayShort(from, today)}`}
            acts={
              <>
                {state.members.length > 0 && <Pick name="Whose week" menu={() => [{ label: 'Everyone', checked: !who, run: () => setWho('') }, { separator: true }, ...state.members.map((m) => ({ label: m.name, checked: who === m.name, run: () => setWho(m.name) }))]}>{who || 'Everyone'}</Pick>}
                <Tool icon="back" name="The week before" onClick={() => setFrom(addDays(from, -7))} />
                <Tool icon="forward" name="The week after" onClick={() => setFrom(addDays(from, 7))} />
              </>
            }
          >
            <ol className="ps-days" aria-label="Day by day" onKeyDown={walk}>
              {days.map((d) => (
                <li key={d.day} data-today={d.day === today || undefined}>
                  <h4>
                    <b>{d.day === today ? 'Today' : dayLong(d.day, d.day).split(' ')[0]}</b>
                    {dayShort(d.day, d.day)}
                  </h4>
                  <div>
                    {d.items.length > 0 && <Rows name={dayLong(d.day, today)}>{d.items.map((h, i) => <OnDay key={`${h.kind}${h.row ?? h.what}${i}`} h={h} state={state} day={d.day} />)}</Rows>}
                    {canEdit && <button type="button" className="ps-day-add" aria-label={`Add to ${dayLong(d.day, today)}`} onClick={() => eventForm(state, undefined, d.day)}>Add</button>}
                  </div>
                </li>
              ))}
            </ol>
          </Part>
        )}
        <div>
          {people}
          {earned.length > 0 && (
            <Part name="To give">
              <Rows name="To give">{earned.map((r) => <Row key={r.path} name={r.earned!.reward} facts={<><span>{r.who}</span><span>{r.habit}, {r.earned!.at} days</span></>} acts={<Btn kind="quiet" disabled={!canEdit} onClick={() => void did(F().claim(r.path, r.earned!.at), `${r.earned!.reward} is given.`)}>It’s given</Btn>} onOpen={() => openModule('family', 'rewards')} />)}</Rows>
            </Part>
          )}
        </div>
      </div>
      {onThisDay && !!mem?.onThisDay.length && <Part name="On this day"><AlbumPrints of={mem.onThisDay.slice(0, 3).map((x) => x.album)} said={(a) => { const y = mem.onThisDay.find((x) => x.album === a)!.years; return y === 1 ? 'A year ago' : `${cap(many(y))} years ago`; }} /></Part>}
    </FamilySheet>
  );
}
