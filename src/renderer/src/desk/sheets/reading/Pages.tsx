// The pages to read, one to a line: a ring for how far through each the reading is, pressed when it is read; how long is
// left; where it came from, and when.

import type { ReadingItem } from '../../../../../shared/feeds';
import { isoOf } from '../../../../../shared/hub';
import { shortWhen } from '../../../../../shared/notes-list';
import { minutesOf, standingOf, type Standing } from '../../../../../shared/reading-sums';
import { minutesWords } from '../../../../../shared/task-plan';
import type { MenuItem } from '../../../components/Menu';
import { Ring } from '../../kit/figures';
import { Cell, type Col, Ledger, type Order, Row, Tool } from '../../kit/parts';

const COLS: Col[] = [
  { id: 'far', w: '26px' },
  { id: 'page', label: 'Page', w: 'minmax(0, 1fr)', sort: true },
  { id: 'site', label: 'From', w: '190px', from: 'm', sort: true },
  { id: 'long', label: 'How long', w: '92px', sort: true },
  { id: 'star', w: '26px', from: 'm' },
  { id: 'came', label: 'Came', w: '64px', from: 'm', end: true, sort: true },
];
const NAMES: Record<Standing, string> = { part: 'Part read', new: 'Not started', read: 'Read' };
export const cameOf = (i: ReadingItem): number => i.published || i.added;

/** How long is left of it, in words; how far it was read when no one knows how long it is. */
export function leftOf(i: ReadingItem): string {
  const m = minutesOf(i);
  if (i.read) return !i.done ? 'Read' : isoOf(i.done) === isoOf(new Date()) ? 'Read today' : `Read ${shortWhen(i.done)}`;
  if (m === undefined) return i.far ? `${Math.round(i.far * 100)}% read` : '';
  return i.far ? `${minutesWords(m)} left` : minutesWords(m);
}
export function RingOf({ i, size = 26 }: { i: ReadingItem; size?: number }) {
  return <Ring part={i.read ? 1 : (i.far ?? 0)} tone="ok" size={size} name={i.read ? 'Read' : i.far ? `${Math.round(i.far * 100)}% read` : 'Not started'} />;
}

export const inOrder = (list: readonly ReadingItem[], order: Order): ReadingItem[] => {
  const page = (a: ReadingItem, b: ReadingItem) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' });
  // The shortest first, and what no one knows the length of last, whichever way round.
  const long = (i: ReadingItem) => minutesOf(i) ?? (order.up ? -1 : 1) * 1e6;
  const by: Record<string, (a: ReadingItem, b: ReadingItem) => number> = { page, site: (a, b) => a.site.localeCompare(b.site), long: (a, b) => long(a) - long(b), came: (a, b) => cameOf(b) - cameOf(a) };
  return list.toSorted((a, b) => (order.up ? -1 : 1) * (by[order.by] ?? page)(a, b) || cameOf(b) - cameOf(a));
};

/** The one being read, and how it stood when it was opened: reading it moves nothing in the list until it is shut. */
export type Opened = { id: string; as: Standing } | null;
export interface Hands {
  open: Opened;
  onOpen(i: ReadingItem): void;
  onRead(i: ReadingItem): void;
  onStar(i: ReadingItem): void;
  menu(i: ReadingItem): MenuItem[];
}
export const stands = (i: ReadingItem, open: Opened): Standing => (open?.id === i.id ? open.as : standingOf(i));

/** `of` is as many as are drawn yet, `all` every one of them. */
export function Pages({ of, all, order, onOrder, hands }: { of: readonly ReadingItem[]; all: readonly ReadingItem[]; order?: Order; onOrder(next: Order): void; hands: Hands }) {
  const line = (i: ReadingItem) => (
    <Row
      key={i.id}
      data={{ 'data-id': i.id }}
      on={i.id === hands.open?.id}
      done={i.read}
      lead={<button type="button" className="rd-ring" aria-pressed={i.read} title={i.read ? 'Not read after all' : 'I have read it'} onClick={() => hands.onRead(i)}><RingOf i={i} /></button>}
      name={i.title}
      say={i.summary}
      facts={<><span data-below="m">{i.site}</span>{i.saved && <span>Kept as a note</span>}{i.starred && <span data-below="m">Starred</span>}<span data-below="m">{shortWhen(cameOf(i))}</span></>}
      cells={
        <>
          <Cell from="m">{i.site}</Cell>
          <Cell>{leftOf(i)}</Cell>
          <Cell from="m"><Tool icon="star" size={15} className="lb-pin" name={i.starred ? 'Take the star off' : 'Star it'} aria-pressed={!!i.starred} onClick={() => hands.onStar(i)} /></Cell>
          <Cell from="m" end>{shortWhen(cameOf(i))}</Cell>
        </>
      }
      onOpen={() => hands.onOpen(i)}
      menu={() => hands.menu(i)}
    />
  );
  const groups = (Object.keys(NAMES) as Standing[]).map((id) => ({ id, of: of.filter((i) => stands(i, hands.open) === id) })).filter((g) => g.of.length);
  const flat = !!order || groups.length < 2;
  return (
    <div className="rd-pages-list">
      <Ledger name="Pages" cols={COLS} order={order} onOrder={onOrder}>{flat && of.map(line)}</Ledger>
      {!flat && groups.map((g) => (
        <section key={g.id} className="pj-group">
          <h2 className="d-sub">{NAMES[g.id]}<span className="d-count">{all.filter((i) => stands(i, hands.open) === g.id).length}</span></h2>
          <Ledger name={NAMES[g.id]} cols={COLS} bare>{g.of.map(line)}</Ledger>
        </section>
      ))}
    </div>
  );
}
