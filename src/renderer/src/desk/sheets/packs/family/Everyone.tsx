// Everyone's week on one page: a day to a line and a column to each person, with who has the car, cooks, does pick-up and
// the bins, and what each has on. A cell pressed changes it; it is kept as a plain line in the family calendar.

import { Fragment, type KeyboardEvent, type MouseEvent, type RefObject } from 'react';
import { DUTIES, setDuty, whoDoes, type DutyId, type DutyLine } from '../../../../../../shared/duties';
import { calendarText, forPerson, type Happening } from '../../../../../../shared/family';
import { dateOf } from '../../../../../../shared/hub';
import { timeWords } from '../../../../../../shared/health';
import { joinNames } from '../../../../../../shared/words';
import { openMenu, type MenuItem } from '../../../../components/Menu';
import * as A from '../../../../state/actions';
import { docs } from '../../../../state/docs';
import { useApp } from '../../../../state/store';
import { dayShort as dayFig } from '../../../kit/figures';
import { briefly } from '../../../kit/words';
import { dayLong } from '../self/days';
import { inTurn } from '../self/turns';
import { eventForm } from './forms';
import { onDay } from './Seven';
import { firstOf, type FamilyProps } from './Sheet';
import { did } from './useFamily';

type State = FamilyProps['state'];
const wordsOf = (h: Happening) => <>{briefly(h.what, 44) || 'Something'}{h.where && <span className="fm-where">, {briefly(h.where, 36)}</span>}</>;
const forAll = (h: Happening): boolean => !h.who.length || h.who.some((w) => /^(?:everyone|everybody|family|all|us)$/i.test(w));

/** Who does it from now on, on a day or on that day every week, written into the calendar and taken back with one press. */
function put(state: State, duty: DutyId, who: string[], when: { day: string } | { weekday: number }, was: string[], on: string): void {
  const path = state.calendarPath;
  const { activities, events, milestones } = state.calendar;
  const holds = [activities, events, milestones].some((of) => of.length) || state.duties.some((l) => l.own);
  const write = (to: string[]) =>
    inTurn(async () => {
      // A calendar that holds something and can't be read just now is never begun again over the top.
      const text = await docs.readThrough(path).catch((e) => { if (holds) throw e; return calendarText(); });
      const next = setDuty(text, state.members, duty, to, when, state.duties.filter((l) => !l.own));
      if (next !== text) await docs.writeThrough(path, next, 'family');
    });
  const d = DUTIES.find((x) => x.id === duty)!;
  void did(write(who), `${who.length ? joinNames(who.map(firstOf)) : 'Nobody'} ${d.does[who.length > 1 ? 1 : 0]} ${on}.`, () => write(was));
}

function choices(state: State, day: string, name: string, items: readonly Happening[], today: string): MenuItem[] {
  const [weekday, called] = [dateOf(day).getDay(), dayLong(day).split(' ')[0]];
  const every: DutyLine[] = state.duties.filter((l) => !l.day && !l.from);
  const ticks = (lines: readonly DutyLine[], when: { day: string } | { weekday: number }, on: string): MenuItem[] =>
    DUTIES.map((d) => {
      const { who } = whoDoes(lines, d.id, day);
      const has = who.includes(name);
      // Given to one person, it is handed over by whoever had it.
      return { label: d.name, checked: has, run: () => put(state, d.id, has ? who.filter((w) => w !== name) : [name], when, who, on) };
    });
  const other = state.duties.find((l) => !l.own && DUTIES.some((d) => whoDoes(state.duties, d.id, day).from.includes(l)) && l.who.includes(name));
  return [
    { heading: `${firstOf(name)}, ${dayLong(day)}` },
    ...ticks(state.duties, { day }, `on ${called}`),
    { label: `Every ${called}`, icon: 'refresh', submenu: ticks(every, { weekday }, `every ${called}`) },
    { separator: true },
    ...items.flatMap((h): MenuItem[] => { const { change } = onDay(h, state, today); return change ? [{ label: briefly(h.what, 40) || 'Something', icon: 'pencil', run: change }] : []; }).slice(0, 5),
    { label: 'Add something else', icon: 'calendar', run: () => eventForm(state, undefined, day, name) },
    ...(other ? [{ label: `Open ${A.titleOf(other.path)}`, icon: 'notes' as const, run: () => void A.openAtLine(other.path, other.line) }] : []),
  ];
}

export function Everyone({ days, state, today, only, page }: { days: readonly { day: string; items: Happening[] }[]; state: State; today: string; only?: string; page: RefObject<HTMLDivElement | null> }) {
  const canEdit = useApp((s) => s.canEdit);
  const people = state.members.filter((m) => !only || m.name === only);
  // The arrows go from cell to cell, whatever lines stand between two days.
  const walk = (e: KeyboardEvent<HTMLElement>) => {
    const step = { ArrowUp: -people.length, ArrowDown: people.length, ArrowLeft: -1, ArrowRight: 1 }[e.key];
    const cells = [...(page.current?.querySelectorAll<HTMLElement>('[data-cell]') ?? [])];
    const at = cells.indexOf(e.target as HTMLElement);
    const to = step && at >= 0 ? cells[at + step] : undefined;
    if (!to || (Math.abs(step!) === 1 && people.length > 1 && Math.floor(at / people.length) !== Math.floor((at + step!) / people.length))) return;
    e.preventDefault();
    to.focus();
  };
  return (
    <div className="d-table-box" ref={page}>
      <table className="d-table fm-everyone" aria-label="Everyone’s week" onKeyDown={walk}>
        <thead><tr><th scope="col">Day</th>{people.map((m) => <th key={m.path} scope="col">{m.name}</th>)}</tr></thead>
        <tbody>
          {days.map(({ day, items }) => {
            const all = items.filter((h) => forAll(h) && h.kind !== 'birthday');
            const head = (
              <th scope="row" rowSpan={all.length ? 2 : undefined}>
                <b>{dayLong(day, day).split(' ')[0]}</b>
                <small>{dayFig(day)}{day === today && <span className="fm-now">, today</span>}</small>
              </th>
            );
            return (
              <Fragment key={day}>
                {/* What everyone is at runs across them all. */}
                {all.length > 0 && (
                  <tr data-today={day === today || undefined} className="fm-all">
                    {head}
                    <td colSpan={people.length}>
                      {all.map((h, i) => { const change = canEdit ? onDay(h, state, today).change : undefined; const words = <>{h.time && <small>{timeWords(h.time)}</small>} {wordsOf(h)}</>; return change ? <button key={i} type="button" onClick={change}>{words}</button> : <div key={i}>{words}</div>; })}
                    </td>
                  </tr>
                )}
                <tr data-today={day === today || undefined}>
                  {!all.length && head}
                  {people.map((m) => {
                    const does = DUTIES.filter((d) => whoDoes(state.duties, d.id, day).who.includes(m.name)).map((d) => d.name);
                    const has = forPerson(items, m.name).filter((h) => !forAll(h) || h.kind === 'birthday');
                    const inside = (
                      <>
                        {does.length > 0 && <b>{does.map((d, i) => <Fragment key={d}><span>{i ? d.toLowerCase() : d}{i < does.length - 1 && ','}</span> </Fragment>)}</b>}
                        {has.map((h, i) => <span key={i}>{h.time && <small>{timeWords(h.time)}</small>} {h.kind === 'birthday' ? 'Birthday' : wordsOf(h)}</span>)}
                      </>
                    );
                    const said = [...does, ...has.map((h) => h.what)].join(', ') || 'nothing';
                    return <td key={m.path}>{canEdit ? <button type="button" data-cell={m.name} aria-haspopup="menu" aria-label={`${m.name}, ${dayLong(day, today)}: ${said}`} onClick={(e: MouseEvent<HTMLElement>) => openMenu(e.currentTarget, choices(state, day, m.name, has, today))}>{inside}</button> : <div>{inside}</div>}</td>;
                  })}
                </tr>
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
