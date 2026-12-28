// The things on lists, whichever list they are on: ticked, started and given their marks where they stand.

import type { ReactNode } from 'react';
import { LIST_FLOW, type ListItem, type ListRecord } from '../../../../../../shared/lists';
import { plainText } from '../../../../../../shared/plain-text';
import { linkOf, siteOf } from '../../../../lib/webLink';
import { useApp } from '../../../../state/store';
import { moneyText } from '../../../../views/workspace/recordParts';
import { Steps } from '../../../kit/figures';
import { Btn, Tick } from '../../../kit/parts';
import { type Col, Ledger } from '../ledger';
import { shortDay } from '../ph';
import { columnsOf, itemMenu, openList, setItem, tickItem } from './useLists';

const MARKS = [1, 2, 3, 4, 5].map((n) => `${n} of 5`);

/** What it was given out of five. The one it has, pressed again, takes it away. */
export function Rate({ l, i }: { l: { path: string }; i: ListItem }) {
  const canEdit = useApp((s) => s.canEdit);
  return <Steps marks name={`${plainText(i.title)}: ${i.rating ? MARKS[i.rating - 1] : 'not rated'}`} of={MARKS} at={(i.rating ?? 0) - 1} onPick={canEdit ? (at) => setItem(l, i, { rating: at + 1 === i.rating ? '' : String(at + 1) }) : undefined} />;
}

/** The next thing it can be, for one that hasn't been started: reading, watching, doing. */
export function Start({ l, i }: { l: { path: string }; i: ListItem }): ReactNode {
  const canEdit = useApp((s) => s.canEdit);
  const doing = LIST_FLOW[i.kind].doing;
  return canEdit && doing && i.state === 'open' && <Btn kind="quiet" title={`Put it under ${doing}`} onClick={() => setItem(l, i, { status: doing })}>Start</Btn>;
}

/** Where a thing leads, when it has a link. */
export function ItemLink({ i }: { i: ListItem }) {
  const href = linkOf(i.link);
  return href && <a className="d-link" href={href} target="_blank" rel="noreferrer">{siteOf(href)}</a>;
}

export function ItemTable({ name, of, lists, today }: { name: string; of: readonly ListItem[]; lists: readonly ListRecord[]; today: string }) {
  const canEdit = useApp((s) => s.canEdit);
  const on = (i: ListItem) => lists.find((l) => l.path === i.list)!;
  const some = (is: (i: ListItem) => unknown) => of.some((i) => !!is(i));
  const cols: Col<ListItem>[] = [
    { name: 'List', from: 'm', w: 'minmax(120px, 1fr)', by: (i) => i.listName, cell: (i) => i.listName },
    ...(some((i) => i.state === 'doing' || (i.state === 'open' && LIST_FLOW[i.kind].doing)) ? [{ name: 'Under way', w: 'minmax(88px, max-content)', by: (i: ListItem) => (i.state === 'doing' ? 1 : null), cell: (i: ListItem) => (i.state === 'doing' ? LIST_FLOW[i.kind].doing : <Start l={on(i)} i={i} />) }] : []),
    ...(some((i) => i.by || i.where) ? [{ name: 'Who or where', from: 'l' as const, w: 'minmax(120px, 1fr)', by: (i: ListItem) => plainText(i.by || i.where), cell: (i: ListItem) => [i.by, i.where].filter(Boolean).map(plainText).join(', ') }] : []),
    ...(some((i) => i.qty) ? [{ name: 'How many', w: 'minmax(80px, max-content)', by: (i: ListItem) => i.qty, cell: (i: ListItem) => i.qty }] : []),
    ...(some((i) => i.price !== null) ? [{ name: 'Price', n: true, by: (i: ListItem) => i.price, cell: (i: ListItem) => i.price !== null && moneyText(i.price) }] : []),
    ...(some((i) => i.rating) ? [{ name: 'Rating', from: 'm' as const, w: '118px', by: (i: ListItem) => i.rating, under: (i: ListItem) => MARKS[(i.rating ?? 1) - 1], cell: (i: ListItem) => (i.rating || (i.state === 'done' && columnsOf(on(i)).includes('rating'))) && <Rate l={on(i)} i={i} /> }] : []),
    ...(some((i) => linkOf(i.link)) ? [{ name: 'Link', from: 'l' as const, w: 'minmax(96px, max-content)', under: false as const, by: (i: ListItem) => siteOf(i.link), cell: (i: ListItem) => <ItemLink i={i} /> }] : []),
    ...(some((i) => i.added) ? [{ name: 'Added', from: 'xl' as const, w: 'minmax(110px, max-content)', under: false as const, by: (i: ListItem) => i.added, cell: (i: ListItem) => shortDay(i.added, today) }] : []),
  ];
  return (
    <Ledger
      name={name}
      first="Name"
      of={of}
      id={(i) => `${i.list}:${i.row}`}
      title={(i) => plainText(i.title)}
      say={(i) => plainText(i.note)}
      tick={(i) => <Tick on={i.state === 'done'} name={`${i.title} is ${LIST_FLOW[i.kind].done[0].toLowerCase()}`} disabled={!canEdit} onChange={(done) => tickItem(on(i), i, done)} />}
      // Read, watched or bought is over with, not crossed out: it is kept for what was thought of it.
      past={(i) => i.state === 'done' || i.state === 'dropped'}
      near={(i) => i.list}
      open={(i) => openList(i.list)}
      menu={(i) => itemMenu(on(i), i)}
      cols={cols}
    />
  );
}
