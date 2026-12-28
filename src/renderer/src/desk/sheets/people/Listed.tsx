// Everybody as a list with what is owed either way, how often you meet, the last time and the next, each changed where it
// stands; as cards; or under the organisations they are from.

import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { longWords } from '../../../../../shared/contact-beat';
import { openMenu } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { openPersonPage } from '../../../state/openRef';
import { Who } from '../../kit/figures';
import { Cell, type Col, Ledger, type Order, Row, useMore } from '../../kit/parts';
import { dayOwed, First, LastMet, Name, NextMeet, Often, type Owed, Owes, personMenu, what } from './bits';
import { firstName, spokeToday } from './data';
import { agoWords, type Known, things } from './known';
import { walk } from './walk';

const COLS: Col[] = [
  { id: 'face', w: '42px' },
  { id: 'name', label: 'Name', w: 'minmax(220px, 1.35fr)', sort: true },
  { id: 'owe', label: 'You owe', w: 'minmax(170px, 1fr)', from: 'l', sort: true },
  { id: 'owed', label: 'Owes you', w: 'minmax(170px, 1fr)', from: 'l', sort: true },
  { id: 'beat', label: 'How often', w: '128px', from: 'xl', sort: true },
  { id: 'last', label: 'Last met', w: '104px', from: 'xl', sort: true },
  { id: 'next', label: 'Next', w: '88px', end: true, sort: true },
];
export interface Group {
  id: string;
  label: ReactNode;
  org?: string;
  of: Known[];
  /** In the order of the alphabet and long enough to look a name up in. */
  letters?: boolean;
  /** Past the first few hundred, the rest come as they are reached. */
  after?: ReactNode;
}
interface Shown {
  today: string;
  canEdit: boolean;
  owed: Owed;
  /** How many weeks back to draw how often you meet. */
  weeks: number;
  near(k: Known): void;
}

/** In the order a heading asks for. What has no such fact stands last either way. */
export function inOrderOf(of: readonly Known[], { by, up }: Order): Known[] {
  const key: Record<string, (k: Known) => string | number | null> = {
    name: () => '',
    owe: (k) => (k.c.youOwe ? -(k.owe.late * 1000 + k.c.youOwe) : null),
    owed: (k) => (k.c.owesYou ? -(k.owed.late * 1000 + k.c.owesYou) : null),
    beat: (k) => -k.rhythm.days.length || null,
    last: (k) => (k.rhythm.since === null ? null : k.rhythm.since),
    next: (k) => k.c.nextMeeting?.date ?? null,
  };
  return of.toSorted((a, b) => {
    const [x, y] = [key[by](a), key[by](b)];
    const names = a.c.name.localeCompare(b.c.name, 'en-AU');
    if (x === null || y === null) return Number(x === null) - Number(y === null) || names;
    return (up ? -1 : 1) * ((typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))) || (by === 'name' ? names : 0)) || names;
  });
}

/** Which way anything is owed on this page. A side with nothing in it has no column, and the other has its room. */
interface Sides { mine: boolean; theirs: boolean }
const colsFor = (sides: Sides): Col[] =>
  COLS.filter((c) => (c.id === 'owe' ? sides.mine : c.id === 'owed' ? sides.theirs : true)).map((c) => ((c.id === 'owe' || c.id === 'owed') && sides.mine !== sides.theirs ? { ...c, w: 'minmax(240px, 1.6fr)' } : c));

/** "You owe 3 things, 1 late." */
const inWords = (side: string, n: number, late: number) => `${side} ${things(n)}${late ? `, ${n === 1 ? 'late' : `${late} late`}` : ''}.`;

function One({ k, letter, under, today, canEdit, owed, weeks, near, sides }: Shown & { sides: Sides; k: Known; letter?: string; /** The organisation they stand under, which needn't be said again. */ under?: string }) {
  const { c } = k;
  const [mine, theirs] = [c.youOweItems, c.owesYouItems];
  return (
    <Row
      data={{ 'data-id': c.id }}
      lead={<>{letter && <span className="pp-letter" aria-hidden="true">{letter}</span>}<Who name={c.name} /></>}
      name={<Name k={k} />}
      say={mine.length || theirs.length ? <span data-below="l">{mine.length > 0 && inWords('You owe', mine.length, k.owe.late)} {theirs.length > 0 && inWords('Owes you', theirs.length, k.owed.late)}</span> : undefined}
      facts={<>{what(c).filter((w) => w !== under).map((w) => <span key={w}>{w}</span>)}{k.rhythm.since !== null && <span data-below="xl">{k.quiet ? `Quiet for ${longWords(k.rhythm.since)}` : `Last met ${agoWords(k.rhythm.since)}`}</span>}</>}
      cells={
        <>
          {sides.mine && <Cell from="l" stack>{mine.length > 0 && <><Owes items={mine} late={k.owe.late} today={today} /><First item={mine[0]} owed={owed} /></>}</Cell>}
          {sides.theirs && <Cell from="l" stack>{theirs.length > 0 && <><Owes items={theirs} late={k.owed.late} today={today} /><First item={theirs[0]} owed={owed} /></>}</Cell>}
          <Cell from="xl"><Often k={k} today={today} weeks={weeks} /></Cell>
          <Cell from="xl"><LastMet k={k} /></Cell>
          <Cell end><NextMeet k={k} today={today} canEdit={canEdit} /></Cell>
        </>
      }
      onOpen={(e) => openPersonPage(c.id, A.whereOf(e))}
      onNear={() => near(k)}
      menu={() => personMenu(c, canEdit)}
    />
  );
}

/** The keys walk the whole page, whatever groups it is in; S says you spoke today. */
function useWalk(find: (id: string) => Known | undefined, canEdit: boolean) {
  const root = useRef<HTMLDivElement>(null);
  const onKeyDownCapture = (e: KeyboardEvent) => {
    const el = e.target as HTMLElement;
    if (walk(e, root.current, '[data-id]', '.d-row-main, h3 > button') || e.key.toLowerCase() !== 's' || e.ctrlKey || e.metaKey || e.altKey || el.closest('input, textarea, select')) return;
    const c = find(el.closest<HTMLElement>('[data-id]')?.dataset.id ?? '')?.c;
    if (c?.path && c.type === 'person' && canEdit) (e.preventDefault(), spokeToday(c.path, firstName(c)));
  };
  return { ref: root, onKeyDownCapture };
}

export function Listed({ groups, order, onOrder, ...at }: Shown & { groups: readonly Group[]; order?: Order; onOrder(next: Order): void }) {
  const all = groups.flatMap((g) => g.of);
  const flat = order ? inOrderOf(all, order) : [];
  const [most, foot] = useMore(flat.length, JSON.stringify(order), 80);
  const walk = useWalk((id) => all.find((k) => k.c.id === id), at.canEdit);
  const sides = { mine: all.some((k) => k.c.youOweItems.length), theirs: all.some((k) => k.c.owesYouItems.length) };
  return (
    <div className="pp-list" {...walk}>
      <Ledger name="People" cols={colsFor(sides)} order={order} onOrder={onOrder}>{order && flat.slice(0, most).map((k) => <One key={k.c.id} k={k} sides={sides} {...at} />)}</Ledger>
      {order ? foot : groups.map((g) => <Grouped key={g.id} g={g} sides={sides} {...at} />)}
    </div>
  );
}
function Grouped({ g, sides, ...at }: Shown & { g: Group; sides: Sides }) {
  const [most, foot] = useMore(g.of.length, g.id, 80);
  const initial = (k: Known) => k.c.name[0]?.toLocaleUpperCase('en-AU') ?? '';
  return (
    <section className="pp-group" data-letters={g.letters || undefined}>
      {g.label && <h2 className="d-sub">{g.label}</h2>}
      <Ledger name={typeof g.label === 'string' ? g.label : g.id} cols={colsFor(sides)} bare>{g.of.slice(0, most).map((k, i) => <One key={k.c.id} k={k} sides={sides} under={g.org} letter={g.letters && initial(k) !== (g.of[i - 1] ? initial(g.of[i - 1]) : '') ? initial(k) : undefined} {...at} />)}</Ledger>
      {foot}
      {g.after}
    </section>
  );
}

/** Each with room for what is owed first either way, and how often you meet. */
export function Cards({ of, today, canEdit, owed, weeks, near }: Shown & { of: readonly Known[] }) {
  const [most, foot] = useMore(of.length, of.length, 60);
  const walk = useWalk((id) => of.find((k) => k.c.id === id), canEdit);
  return (
    <div {...walk}>
      <div className="g-cards">
        {of.slice(0, most).map((k) => {
          const { c } = k;
          return (
            <article key={c.id} className="g-card pp-card" data-id={c.id} onPointerEnter={() => near(k)} onFocus={() => near(k)} onContextMenu={(e) => (e.preventDefault(), openMenu(e, personMenu(c, canEdit)))}>
              <header>
                <Who name={c.name} size="big" />
                <div>
                  <h3><button type="button" onClick={(e) => openPersonPage(c.id, A.whereOf(e))}><Name k={k} /></button></h3>
                  <p className="d-facts">{what(c).map((w) => <span key={w}>{w}</span>)}</p>
                  <Often k={k} today={today} weeks={weeks} />
                </div>
              </header>
              {([['You owe', c.youOweItems, k.owe.late], ['Owes you', c.owesYouItems, k.owed.late]] as const).map(([side, items, late]) => items.length > 0 && (
                <section key={side}>
                  <h4>{side}<Owes items={items} late={late} today={today} /></h4>
                  {items.slice(0, 2).map((x) => <div key={x.id} className="pp-card-one"><First item={x} owed={owed} />{items.length > 1 && x.date && <small data-late={x.date < today || undefined}>{dayOwed(x, owed)}</small>}</div>)}
                </section>
              ))}
              <footer><LastMet k={k} /><NextMeet k={k} today={today} canEdit={canEdit} /></footer>
            </article>
          );
        })}
      </div>
      {foot}
    </div>
  );
}
