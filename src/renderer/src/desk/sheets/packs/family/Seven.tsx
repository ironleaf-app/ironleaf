// The week as seven days side by side: what is on each, its time, and the faces of who is there. Something on one day is
// dragged to another to move it, or moved from its menu.

import { useState, type KeyboardEvent, type ReactNode } from 'react';
import { doesList } from '../../../../../../shared/duties';
import { ageOn, type Happening } from '../../../../../../shared/family';
import { addDays, timeWords } from '../../../../../../shared/health';
import { openMenu, type MenuItem } from '../../../../components/Menu';
import { useApp } from '../../../../state/store';
import { dayShort as dayFig, Whos } from '../../../kit/figures';
import { briefly } from '../../../kit/words';
import { dayLong } from '../self/days';
import { activityForm, eventForm } from './forms';
import { same, type FamilyProps } from './Sheet';
import { did, F } from './useFamily';

type Day = { day: string; items: Happening[] };
const DRAG = 'application/x-ironleaf-family-event';

/** What can be done with something on a day: changed, moved to another day, taken off. */
export function onDay(h: Happening, state: FamilyProps['state'], today: string): { change?(): void; menu?(): MenuItem[] } {
  const event = h.kind === 'event' ? state.calendar.events.find((x) => x.row === h.row) : undefined;
  const weekly = h.kind === 'activity' ? state.calendar.activities.find((x) => x.row === h.row) : undefined;
  if (!event && !weekly) return {};
  const change = event ? () => eventForm(state, event) : () => activityForm(state, weekly);
  const back: Record<string, string> = event ? { Date: event.date, Time: event.time ?? '', Who: event.who.join(', '), What: event.what, Where: event.where ?? '' } : { Who: weekly!.who.join(', '), What: weekly!.what, Day: weekly!.dayWords, Time: weekly!.time ?? '', Where: weekly!.where ?? '', Until: weekly!.until ?? '' };
  const section = event ? 'Events' : 'Activities';
  const row = (event ?? weekly)!;
  return {
    change,
    menu: () => [
      { label: 'Change it', icon: 'pencil', run: change },
      ...(event ? [{ label: 'Move it to', icon: 'calendar' as const, submenu: Array.from({ length: 14 }, (_, i) => addDays(today, i)).map((d) => ({ label: d === today ? 'Today' : dayLong(d, today), checked: d === event.date, run: () => void moveTo(state, event.row, d) })) }] : []),
      { separator: true },
      { label: event ? 'Take it off the calendar' : 'Take it off every week', icon: 'trash', danger: true, run: () => void did(F().remove(section, row.row), `${row.what || 'It'} is off the calendar.`, () => F().add(section, back)) },
    ],
  };
}

export function moveTo(state: FamilyProps['state'], row: number, day: string): Promise<boolean> | undefined {
  const e = state.calendar.events.find((x) => x.row === row);
  if (!e || e.date === day) return undefined;
  const on = (date: string) => F().set('Events', row, { Date: date, Time: e.time ?? '', Who: e.who.join(', '), What: e.what, Where: e.where ?? '' });
  return did(on(day), `${e.what || 'It'} is on ${dayLong(day)}.`, () => on(e.date));
}

const EVERYONE = /^(everyone|everybody|family|all|us)$/i;
/** The people something is for, by the names on their cards. */
export const goes = (h: Happening, state: FamilyProps['state']): string[] =>
  h.who.some((w) => EVERYONE.test(w)) && state.members.length ? state.members.map((m) => m.name) : h.who.map((w) => state.members.find((m) => same(m.name, w) || same(m.name.split(/\s+/)[0], w))?.name ?? w);

export function Seven({ days, state, today, only }: { days: readonly Day[]; state: FamilyProps['state']; today: string; /** One person's week: what they do of what is shared out, and nobody else's. */ only?: string }) {
  const canEdit = useApp((s) => s.canEdit);
  const [over, setOver] = useState('');
  const walk = (e: KeyboardEvent<HTMLElement>) => {
    const step = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
    const at = e.target as HTMLElement;
    if (!step || !at.matches('button')) return;
    const columns = [...e.currentTarget.querySelectorAll<HTMLElement>(':scope > li')].map((c) => [...c.querySelectorAll<HTMLElement>('button')]);
    const col = columns.findIndex((c) => c.includes(at));
    const next = columns[col + step[0]];
    const to = next?.[Math.min(next.length - 1, columns[col].indexOf(at) + step[1])];
    if (!to) return;
    e.preventDefault();
    to.focus();
  };
  return (
    <ol className="fm-seven" aria-label="Day by day" onKeyDown={walk}>
      {days.map(({ day, items }) => (
        <li
          key={day}
          data-today={day === today || undefined}
          data-over={over === day || undefined}
          onDragOver={(e) => { if (canEdit && e.dataTransfer.types.includes(DRAG)) { e.preventDefault(); setOver(day); } }}
          onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(''); }}
          onDrop={(e) => { e.preventDefault(); setOver(''); const row = e.dataTransfer.getData(DRAG); if (row) void moveTo(state, Number(row), day); }}
        >
          <h4><b>{day === today ? 'Today' : dayLong(day, day).split(' ')[0]}</b><span>{dayFig(day)}</span></h4>
          {doesList(state.duties, day, only).length > 0 && <p>{doesList(state.duties, day, only).map(([what, who]) => <span key={what}>{only ? what : `${what}: ${who}`}</span>)}</p>}
          {items.map((h, i) => {
            const { change, menu } = canEdit ? onDay(h, state, today) : {};
            const who = goes(h, state);
            const born = h.kind === 'birthday' && state.members.find((m) => same(m.name, h.who[0] ?? ''))?.born;
            const inside: ReactNode = (
              <>
                {(h.time || born) && <small>{h.time ? timeWords(h.time) : `turns ${ageOn(born || undefined, day)}`}</small>}
                <b>{born ? `${h.who[0]}’s birthday` : briefly(h.what, 64) || 'Something'}</b>
                {h.where && <span>{briefly(h.where, 48)}</span>}
                {who.length > 0 && <Whos of={who} most={4} />}
              </>
            );
            const key = `${h.kind}${h.row ?? h.what}${i}`;
            return change ? (
              <button key={key} type="button" title={h.kind === 'activity' ? 'Every week' : undefined} draggable={h.kind === 'event'} onDragStart={(e) => { e.dataTransfer.setData(DRAG, String(h.row)); e.dataTransfer.effectAllowed = 'move'; }} onClick={change} onContextMenu={(e) => { e.preventDefault(); openMenu(e, menu!()); }}>{inside}</button>
            ) : <div key={key}>{inside}</div>;
          })}
          {canEdit && <button type="button" className="fm-add" aria-label={`Add to ${dayLong(day, today)}`} onClick={() => eventForm(state, undefined, day)}>Add</button>}
        </li>
      ))}
    </ol>
  );
}
