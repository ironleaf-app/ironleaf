// The projects as a board: a lane for how each is going, its stage, or who leads it. Dragging one to another lane says so
// in its page; from the keyboard, Alt with the arrows does the same. A lane with nothing in it keeps to its name.

import { useState } from 'react';
import type { ProjectCard } from '../../../../../shared/types';
import type { MenuItem } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { Whos } from '../../kit/figures';
import type { JobsApi } from '../../work/jobs';
import { keep, kept, type TicketBook } from '../view/book';
import { Lanes, type Lane } from '../view/Lanes';
import { type Change, DueDay, Far, NextStep, peopleOf, ToDo } from './bits';
import type { Card } from './cards';
import { type BoardBy, laneOf, LANES, NOBODY, toLane } from './say';

const KEPT = 'nv-projects-board-folded';
const MARK: Record<string, string> = { 'off-track': 'coral', 'at-risk': 'amber', 'on-track': 'leaf', active: 'leaf', planning: 'sky' };
let carried: Card | null = null;

/** The lanes of a list of projects, the same ones whichever way they are shown. */
export function lanesOf(cards: readonly Card[], by: BoardBy, today: number): { id: string; label: string; cards: Card[] }[] {
  const at = (c: ProjectCard) => laneOf(c, by, today);
  const lanes: [string, string][] = by === 'owner' ? [...new Set(cards.map(at))].sort((a, b) => Number(a === NOBODY) - Number(b === NOBODY) || a.localeCompare(b)).map((x) => [x, x]) : LANES[by];
  return lanes.map(([id, label]) => ({ id, label, cards: cards.filter((c) => at(c) === id) }));
}

export function Board({ cards, by, today, canEdit, change, finish, menu, api, near }: { cards: Card[]; by: BoardBy; today: number; canEdit: boolean; change: Change; finish(path: string): void; menu(c: Card): MenuItem[]; api: JobsApi; near(c: Card): void }) {
  const [folded, setFolded] = useState<string[]>(() => kept<string[]>(KEPT, []));
  const fold = (id: string) => {
    const next = folded.includes(id) ? folded.filter((x) => x !== id) : [...folded, id];
    setFolded(next);
    keep(KEPT, next);
  };
  const put = (c: Card, lane: string) => {
    if (laneOf(c, by, today) === lane || !canEdit) return;
    if (by !== 'owner' && lane === 'done') return finish(c.path);
    const { sets, says } = toLane(c, by, lane, today);
    change(c, sets.map((e) => ({ kind: 'set', ...e })), says);
  };
  const book: TicketBook<Card> = {
    id: (c) => c.path,
    name: (c) => c.name,
    open: (c, e) => A.openPath(c.path, { where: e?.ctrlKey || e?.metaKey || e?.button === 1 ? 'beside' : 'current' }),
    menu,
    done: () => false,
    lift: (e, c) => {
      carried = c;
      e.dataTransfer.setData('text/plain', c.path);
      e.dataTransfer.effectAllowed = 'move';
      addEventListener('dragend', () => (carried = null), { once: true, capture: true });
    },
    held: () => carried,
    near,
  };
  const lanes: Lane<Card>[] = lanesOf(cards, by, today).map((l) => {
    const late = l.cards.reduce((n, c) => n + c.late, 0);
    return {
      key: l.id,
      label: l.label,
      rows: l.cards,
      folded: folded.includes(`${by}:${l.id}`),
      fold: () => fold(`${by}:${l.id}`),
      mark: by === 'owner' ? undefined : (MARK[l.id] ?? 'stone'),
      say: late > 0 && l.id !== 'off-track' ? `${late} ${late === 1 ? 'task' : 'tasks'} late` : undefined,
      take: (c) => (canEdit && laneOf(c, by, today) !== l.id ? { words: `Move ${c.name} to ${l.label}`, run: () => put(c, l.id) } : null),
      put: canEdit ? (c) => put(c, l.id) : undefined,
      foot: l.cards.length ? undefined : <p className="d-said">Nothing here.</p>,
    };
  });
  return (
    <Lanes
      name="Projects"
      book={book}
      lanes={lanes}
      top={(c) => (
        <span className="pj-ticket-top">
          <Far c={c} today={today} size={42} />
          <DueDay c={c} today={today} change={change} canEdit={canEdit} />
        </span>
      )}
      more={(c) => (
        <span className="pj-ticket-foot">
          {!!c.steps.length && <NextStep c={c} api={api} day={false} />}
          <span><ToDo c={c} />{by !== 'owner' && <Whos of={peopleOf(c)} />}</span>
        </span>
      )}
    />
  );
}
