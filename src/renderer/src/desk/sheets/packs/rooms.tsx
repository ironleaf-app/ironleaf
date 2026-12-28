// Rooms as cards, each with the things kept in it. A thing is dragged into another room, or put there from its menu.

import { useState, type MouseEvent, type ReactNode } from 'react';
import { openMenu, type MenuItem } from '../../../components/Menu';
import { useApp } from '../../../state/store';
import { Shape, type Stands } from '../../kit/figures';
import { bared } from '../../kit/words';
import { Card, Cards } from './card';

export interface RoomCard {
  name: string;
  under?: ReactNode;
  words?: string;
  foot?: ReactNode;
  open?(e: MouseEvent): void;
}
export interface Placed<T> {
  id(x: T): string;
  name(x: T): string;
  room(x: T): string;
  is(x: T): Stands;
  words(x: T): string;
  open(x: T, e: MouseEvent): void;
  menu(x: T): MenuItem[];
  put(x: T, room: string): void;
}

let held: { room: string; put(room: string): void } | null = null;
const same = (a: string, b: string) => a.trim().toLocaleLowerCase('en-AU') === b.trim().toLocaleLowerCase('en-AU');

export function RoomCards<T>({ rooms, of, as }: { rooms: readonly RoomCard[]; of: readonly T[]; as: Placed<T> }) {
  const canEdit = useApp((s) => s.canEdit);
  const [over, setOver] = useState('');
  const loose = of.filter((x) => !rooms.some((r) => r.name && same(r.name, as.room(x))));
  const all: RoomCard[] = [...rooms, ...(loose.length ? [{ name: '' }] : [])];
  return (
    <Cards name="Rooms">
      {all.map((r) => {
        const here = r.name ? of.filter((x) => same(r.name, as.room(x))) : loose;
        return (
          <div
            key={r.name || 'none'}
            className="sy-drop"
            data-over={over === (r.name || '-') || undefined}
            onDragOver={(e) => held && !same(held.room, r.name) && (e.preventDefault(), setOver(r.name || '-'))}
            onDragLeave={() => setOver('')}
            onDrop={(e) => held && (e.preventDefault(), setOver(''), held.put(r.name))}
          >
            <Card name={r.name || 'No room yet'} stand={r.under && <span className="d-count">{bared(r.under)}</span>} foot={r.foot} onOpen={r.open}>
              {r.words && <p>{bared(r.words)}</p>}
              {here.length > 0 && (
                <ul className="sy-inside">
                  {here.map((x) => (
                    <li
                      key={as.id(x)}
                      draggable={canEdit}
                      onDragStart={(e) => {
                        held = { room: as.room(x), put: (room) => as.put(x, room) };
                        e.dataTransfer.setData('text/plain', as.name(x));
                        addEventListener('dragend', () => (held = null), { once: true, capture: true });
                      }}
                    >
                      <button
                        type="button"
                        onClick={(e) => as.open(x, e)}
                        onContextMenu={(e) => (e.preventDefault(), e.stopPropagation(), openMenu(e, [{ label: 'Put it in', icon: 'grid', disabled: !canEdit, submenu: rooms.map((to) => ({ label: to.name, checked: same(to.name, as.room(x)), run: () => as.put(x, to.name) })) }, ...as.menu(x)]))}
                      >
                        <Shape of={as.is(x)} />
                        <span>{bared(as.name(x))}<small>{bared(as.words(x))}</small></span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        );
      })}
    </Cards>
  );
}
