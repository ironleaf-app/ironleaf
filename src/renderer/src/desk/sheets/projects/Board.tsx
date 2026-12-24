// The projects as a board: a lane for how each is going, its stage, or who leads it. Dragging one to another lane says so
// in its page; from the keyboard, Alt with the arrows does the same.

import { useEffect, useRef, useState, type DragEvent } from 'react';
import { isFinished } from '../../../../../shared/finished';
import type { ProjectEdit } from '../../../../../shared/project-file';
import type { ProjectCard } from '../../../../../shared/types';
import { openMenu, type MenuItem } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { dayOfCard, nextOf } from './List';
import { type BoardBy, cardStanding, HOLD, LANES, laneOf, NOBODY, toLane } from './say';

export function Board({ cards, by, today, canEdit, change, finish, menu }: { cards: ProjectCard[]; by: BoardBy; today: number; canEdit: boolean; change(c: ProjectCard, edits: ProjectEdit[], says?: string): void; finish(path: string): void; menu(c: ProjectCard): MenuItem[] }) {
  const [over, setOver] = useState('');
  const board = useRef<HTMLDivElement>(null);
  /** The card just moved from the keyboard: the keys stay with it while it settles (it moves again once its tasks are counted). */
  const moved = useRef({ path: '', till: 0 });
  useEffect(() => {
    if (Date.now() < moved.current.till && document.activeElement === document.body) board.current?.querySelector<HTMLElement>(`[data-path="${CSS.escape(moved.current.path)}"]`)?.focus();
  });
  const at = (c: ProjectCard) => laneOf(c, by, today);
  const lanes: [string, string][] = by === 'owner' ? [...new Set(cards.map(at))].sort((a, b) => Number(a === NOBODY) - Number(b === NOBODY) || a.localeCompare(b)).map((x) => [x, x]) : LANES[by].filter(([id]) => by === 'status' || id !== HOLD || cards.some((c) => at(c) === HOLD));
  const put = (c: ProjectCard, lane: string) => {
    if (at(c) === lane || !canEdit) return;
    if (by !== 'owner' && lane === 'done') return finish(c.path);
    const { sets, says } = toLane(c, by, lane, today);
    change(c, sets.map((e) => ({ kind: 'set', ...e })), says);
  };
  const drop = (lane: string) => ({
    onDragOver: (e: DragEvent) => (e.preventDefault(), setOver(lane)),
    onDragLeave: (e: DragEvent) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(''),
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      setOver('');
      const c = cards.find((x) => x.path === e.dataTransfer.getData('text/plain'));
      if (c) put(c, lane);
    },
  });
  return (
    <div className="d-board" ref={board}>
      {lanes.map(([id, label], i) => {
        const mine = cards.filter((c) => at(c) === id);
        return (
          <section key={id} className={`d-lane${over === id ? ' is-drop' : ''}`} aria-label={`${label}, ${mine.length}`} {...drop(id)}>
            <header><h2 className="d-sub">{label}</h2><span className="d-count">{mine.length}</span></header>
            {mine.map((c) => {
              const day = isFinished(c.status) ? null : dayOfCard(c, today);
              const next = isFinished(c.status) ? '' : nextOf(c);
              const stand = cardStanding(c, today);
              return (
                <button
                  key={c.path}
                  type="button"
                  className="d-ticket pj-ticket"
                  data-movable={canEdit || undefined}
                  data-path={c.path}
                  draggable={canEdit}
                  onDragStart={(e) => (e.dataTransfer.setData('text/plain', c.path), (e.dataTransfer.effectAllowed = 'move'))}
                  onClick={(e) => A.openPath(c.path, { where: A.whereOf(e) })}
                  onContextMenu={(e) => (e.preventDefault(), openMenu(e, menu(c)))}
                  onKeyDown={(e) => {
                    const step = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
                    if (!step) {
                      const to = e.key === 'ArrowDown' ? e.currentTarget.nextElementSibling : e.key === 'ArrowUp' ? e.currentTarget.previousElementSibling : null;
                      if (to?.matches('button')) (e.preventDefault(), (to as HTMLElement).focus());
                      return;
                    }
                    e.preventDefault();
                    if (e.altKey && lanes[i + step]) (moved.current = { path: c.path, till: Date.now() + 5000 }), put(c, lanes[i + step][0]);
                    else if (!e.altKey) e.currentTarget.closest('.d-board')!.querySelectorAll('.d-lane')[i + step]?.querySelector<HTMLElement>('.d-ticket')?.focus();
                  }}
                >
                  <b>{c.name}</b>
                  {next && <span className="d-say">{next}</span>}
                  <span className="d-facts">{day && <span className={day.late ? 'd-late' : undefined}>{day.words}</span>}{by !== 'owner' && c.owner && <span>{c.owner}</span>}{(by === 'health' ? id === HOLD : stand.open) && stand.words !== label && <span>{stand.words}</span>}</span>
                </button>
              );
            })}
            {!mine.length && <p className="d-said">Nothing here.</p>}
          </section>
        );
      })}
    </div>
  );
}
