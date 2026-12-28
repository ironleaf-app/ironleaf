// The starting points: each as a small picture of the page it makes, or as a line.

import type { MouseEvent } from 'react';
import type { NoteMeta } from '../../../../../shared/types';
import { shortWhen } from '../../../../../shared/notes-list';
import type { SetHolds } from '../../../../../shared/template-makes';
import type { GalleryTemplate } from '../../../../../shared/template-gallery';
import type { TemplateInfo } from '../../../../../shared/templates';
import { openMenu, type MenuItem } from '../../../components/Menu';
import { todayIso } from '../../../state/starterTemplates';
import { Cell, type Col, Ledger, type Order, Row } from '../../kit/parts';
import { SmallPage } from '../library/Cards';
import { some } from '../today/say';
import { walkCards } from '../view/walk';
import { plainWords } from './made';
import { SetPicture } from './SetPicture';

/** One starting point, whoever's it is. */
export interface Point {
  id: string;
  name: string;
  say: string;
  group: string;
  use: string;
  go(): void;
  mine?: TemplateInfo;
  gallery?: GalleryTemplate;
  /** The page it makes, or what the whole set holds. */
  text?: string;
  holds?: SetHolds;
  /** The notes made from it so far, and when it was last used here. */
  made: readonly NoteMeta[];
  used?: number;
}

export interface Hand {
  chosen?: Point;
  press(e: MouseEvent, p: Point): void;
  menu(p: Point): MenuItem[];
}
export type Groups = readonly (readonly [string, readonly Point[]])[];

/** What is known about it in a few words: what a set or a project starts with, how much a template has made. */
export function factsOf(p: Point): string {
  if (p.holds) return `${some(p.holds.notes, 'note', 'notes', true)} and ${some(p.holds.views.length, 'view')}`;
  const c = p.mine?.counts;
  if (c) return [c.next && some(c.next, 'step'), c.dates && some(c.dates, 'key date')].filter(Boolean).join(', ').replace(/^./, (x) => x.toUpperCase());
  return p.made.length ? `${some(p.made.length, 'note', 'notes', true)} made` : '';
}

const Heading = ({ name, of }: { name: string; of: readonly Point[] }) => <h2 className="d-sub">{name}<span className="d-count">{of.length}</span></h2>;

function Card({ p, hand }: { p: Point; hand: Hand }) {
  const facts = factsOf(p);
  const own = p.mine && !p.mine.builtIn;
  return (
    <div className="lb-card" data-on={p === hand.chosen || undefined} onContextMenu={(e) => (e.preventDefault(), openMenu(e, hand.menu(p)))}>
      <div className="lb-front" aria-hidden="true">
        {p.holds && 'def' in p.holds.first ? <div className="lb-small tp-set" inert><SetPicture of={p.holds.first} book={p.holds.book} today={todayIso()} /></div> : <SmallPage text={p.text ?? ''} from={p.id} />}
      </div>
      <button type="button" className="lb-open" onClick={(e) => hand.press(e, p)}>{plainWords(p.name)}</button>
      <p>{plainWords(p.say)}</p>
      {(facts || own) && <small>{facts && <span>{facts}</span>}{own && <span>Yours</span>}</small>}
    </div>
  );
}

export const Pictures = ({ groups, hand }: { groups: Groups; hand: Hand }) => (
  <div className="tp-wall" onKeyDown={walkCards}>
    {groups.map(([name, of]) => (
      <section key={name} className="pj-group">
        <Heading name={name} of={of} />
        <ul className="lb-cards">{of.map((p) => <li key={p.id} data-id={p.id}><Card p={p} hand={hand} /></li>)}</ul>
      </section>
    ))}
  </div>
);

const NAME: Col = { id: 'name', label: 'Name', w: 'minmax(0, 1fr)', sort: true };
const YOURS: Col[] = [NAME, { id: 'made', label: 'Notes made', w: '92px', from: 'm', end: true, sort: true }, { id: 'used', label: 'Last used', w: '84px', from: 'm', end: true, sort: true }];
const SETS: Col[] = [NAME, { id: 'notes', label: 'Notes', w: '56px', from: 'm', end: true, sort: true }, { id: 'views', label: 'Views', w: '56px', from: 'm', end: true, sort: true }];
const SORTS: Partial<Record<string, (p: Point) => number>> = { made: (p) => p.made.length, used: (p) => p.used ?? 0, notes: (p) => p.holds?.notes ?? 0, views: (p) => p.holds?.views.length ?? 0 };

/** In the order of a heading: by name from A, by a number from the most. */
export function inOrder(of: readonly Point[], order: Order): Point[] {
  const by = SORTS[order.by];
  const up = order.up ? 1 : -1;
  return of.toSorted((a, b) => (by ? by(a) - by(b) : 0) * up || a.name.localeCompare(b.name) * (by ? 1 : up));
}

export function Lines({ groups, order, onOrder, hand }: { groups: Groups; order?: Order; onOrder(next: Order): void; hand: Hand }) {
  const all = groups.flatMap(([, of]) => of);
  const sets = all.some((p) => p.holds);
  // The two columns come once there is something to say in them.
  const cols = sets ? SETS : all.some((p) => p.made.length || p.used) ? YOURS : [NAME];
  const line = (p: Point) => (
    <Row
      key={p.id}
      name={plainWords(p.name)}
      say={plainWords(p.say)}
      facts={<>{p.mine && !p.mine.builtIn && <span>Yours</span>}{cols === YOURS && factsOf(p) && <span data-below="m">{factsOf(p)}</span>}</>}
      on={p === hand.chosen}
      onOpen={(e) => hand.press(e, p)}
      menu={() => hand.menu(p)}
      data={{ 'data-id': p.id }}
      cells={
        sets ? (
          <><Cell from="m" end>{p.holds!.notes}</Cell><Cell from="m" end>{p.holds!.views.length}</Cell></>
        ) : cols === YOURS ? (
          <><Cell from="m" end>{p.made.length || ''}</Cell><Cell from="m" end>{p.used ? shortWhen(p.used) : ''}</Cell></>
        ) : undefined
      }
    />
  );
  return (
    <div className="lb-list tp-list">
      {cols.length > 1 && <Ledger name="Templates" cols={cols} order={order} onOrder={onOrder}>{order && inOrder(all, order).map(line)}</Ledger>}
      {!(order && cols.length > 1) && groups.map(([name, of]) => (
        <section key={name} className="pj-group">
          <Heading name={name} of={of} />
          <Ledger name={name} cols={cols} bare>{of.map(line)}</Ledger>
        </section>
      ))}
    </div>
  );
}
