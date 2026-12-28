// Lists opens on how much of each is done, what is next on it with its tick, and a line to write one more. Its numbers
// show the same things wherever they are kept.

import { LIST_FLOW, type ListItem, type ListRecord } from '../../../../../../shared/lists';
import { plainText } from '../../../../../../shared/plain-text';
import * as A from '../../../../state/actions';
import { usePartOn } from '../../../../state/modules';
import { useApp } from '../../../../state/store';
import { Ring } from '../../../kit/figures';
import { LIST_KEYS, PackStart } from '../../../kit/pack';
import { Btn, Part, Row, Rows, Tick } from '../../../kit/parts';
import { cap } from '../../today/Line';
import { Card, Cards } from '../card';
import { type Kind, useNarrow } from '../narrow';
import { LineBox } from '../ph';
import { listed } from '../self/words';
import { ListsSheet, type ListsProps } from './Sheet';
import { ItemTable } from './tables';
import { addItem, aOne, itemMenu, listForm, listMenu, openList, startList, tickItem, toDo } from './useLists';

const THINGS: Kind<ListItem>[] = [
  { id: 'doing', label: 'under way', is: (i) => i.state === 'doing' },
  { id: 'buy', label: 'to buy', is: (i) => i.state === 'open' && i.kind === 'Shopping' },
  { id: 'open', label: 'to get to', is: (i) => i.state === 'open' && i.kind !== 'Shopping' },
  { id: 'done', label: 'done', is: (i) => i.state === 'done' },
  { id: 'best', label: 'given 5 of 5', is: (i) => i.rating === 5 },
];
const NEXT = 3;

/** One list: how much of it is done, the next few things on it, and a line to write another. `under`: what is under way
 *  isn't drawn above, so it comes first here. */
function ListCard({ l, under }: { l: ListRecord; under: boolean }) {
  const canEdit = useApp((s) => s.canEdit);
  const f = LIST_FLOW[l.kind];
  const left = [...l.items.filter((i) => under && i.state === 'doing'), ...l.items.filter((i) => i.state === 'open')];
  const all = l.open + l.doing + l.done;
  const few = left.length > NEXT + 1 ? NEXT : left.length;
  return (
    <Card
      figure={<Ring part={l.done ? l.done / all : null} tone="ok" name={l.done ? `${l.done} of ${all} ${f.done[0].toLowerCase()}` : 'Nothing done yet'} />}
      name={l.name}
      stand={<>{l.for && <small>For {l.for}</small>}<span className="d-facts">{l.open > 0 && <span>{l.open} {toDo(l.kind)}</span>}{l.doing > 0 && f.doing && <span>{l.doing} {f.doing.toLowerCase()}</span>}{l.done > 0 && <span>{l.done} {f.done[0].toLowerCase()}</span>}</span></>}
      near={l.path}
      onOpen={() => openList(l.path)}
      menu={() => [...listMenu(l), { separator: true }, { label: 'Open its note', icon: 'notes', run: () => void A.openPath(l.path, { where: 'beside' }) }, { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(l.path) }]}
    >
      <div className="ps-next-few">
        {!left.length && l.items.length > 0 && <p className="d-said">Nothing left to {f.verb}.</p>}
        {left.length > 0 && (
          <Rows name={`Next on ${l.name}`}>
            {left.slice(0, few).map((i) => (
              <Row
                key={i.row}
                tick={<Tick on={false} name={`${i.title} is ${f.done[0].toLowerCase()}`} disabled={!canEdit} onChange={() => tickItem(l, i, true)} />}
                name={plainText(i.title)}
                aside={i.state === 'doing' ? f.doing : i.qty || plainText(i.by || i.where)}
                onOpen={() => openList(l.path)}
                menu={() => itemMenu(l, i)}
              />
            ))}
          </Rows>
        )}
        {left.length > few && <button type="button" className="d-link" onClick={() => openList(l.path)}>{left.length - few} more</button>}
        {canEdit && <LineBox name={`Add ${aOne(l.kind)}`} save={(title) => addItem(l, { title })} />}
      </div>
    </Card>
  );
}

export function ListsHome({ tab, m }: ListsProps) {
  const canEdit = useApp((s) => s.canEdit);
  const nextOn = usePartOn('lists', 'next');
  const { numbers, of, on } = useNarrow(THINGS, m.lists.flatMap((l) => l.items), 'The things on your lists');
  if (!m.lists.length)
    return (
      <ListsSheet tab={tab} m={m}>
        <PackStart
          id="lists"
          title="Whatever you mean to get to"
          line="Books, films, the shopping, or a list of your own. Tick things off, and keep what you thought of them."
          starters={[
            { title: 'Books to read', line: 'Who wrote it, and what you gave it after.', run: () => void startList('Books to read', 'Reading') },
            { title: 'Films to watch', line: 'Where it is on, and what is under way.', run: () => void startList('Films to watch', 'Watching') },
            { title: 'Shopping', line: 'What is still needed shows on Today.', run: () => void startList('Shopping', 'Shopping') },
            { title: 'Something else', line: 'Places, gifts, music, or your own kind.', run: listForm },
          ]}
        />
      </ListsSheet>
    );
  const under = nextOn && m.doing.length > 0;
  return (
    <ListsSheet
      tab={tab}
      m={m}
      lede={m.doing.length ? cap(`${listed(m.doing.map((i) => plainText(i.title)))} ${m.doing.length === 1 ? 'is' : 'are'} under way.`) : 'Nothing is under way. Pick the next thing below.'}
      acts={<Btn kind="main" disabled={!canEdit} onClick={listForm}>New list</Btn>}
      top={numbers}
      keys={(!!on || under) && LIST_KEYS}
    >
      <div>
        {on ? <Part name={cap(THINGS.find((k) => k.id === on)!.label)} count={of.length}><ItemTable name="Things on your lists" of={of} lists={m.lists} today={m.today} /></Part> : (
          <>
            {under && <Part name="Under way" count={m.doing.length}><ItemTable name="Under way" of={m.doing} lists={m.lists} today={m.today} /></Part>}
            <Part name="Your lists" count={m.lists.length}><Cards name="Your lists">{m.lists.map((l) => <ListCard key={l.path} l={l} under={!under} />)}</Cards></Part>
          </>
        )}
      </div>
    </ListsSheet>
  );
}
