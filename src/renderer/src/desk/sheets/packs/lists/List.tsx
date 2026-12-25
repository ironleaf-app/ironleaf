// One list, written straight into: a blank line to add, then what is under way, what is to come, and what is done.

import { useRef, useState } from 'react';
import { LIST_KINDS } from '../../../../../../shared/life-records';
import { LIST_FLOW, type ListItem } from '../../../../../../shared/lists';
import { plainText } from '../../../../../../shared/plain-text';
import { openMenu } from '../../../../components/Menu';
import { linkOf, siteOf } from '../../../../lib/webLink';
import { useApp } from '../../../../state/store';
import { moneyText } from '../../../../views/workspace/recordParts';
import { Facts } from '../../../kit/pack';
import { Btn, Find, None, Part, Tick, Tool } from '../../../kit/parts';
import { cap } from '../../today/Line';
import { asRead, Cell, NewLine, Put, PutOne } from '../self/Put';
import { ListsSheet, type ListsProps } from './Sheet';
import { addItem, aOne, columnsOf, headOf, itemMenu, listMenu, saysOf, setItem, setList, tickItem, toDo } from './useLists';

const STARS = [5, 4, 3, 2, 1].map((n) => ({ id: String(n), label: `${n} of 5` }));
const FEW = 12;

/** A cell that may hold a link: it reads plainly, and is changed as it is written. */
const Words = (p: Parameters<typeof Cell>[0]) => (asRead(p.value) === p.value ? <Cell {...p} /> : <Put name={p.name} value={p.value} shown={asRead(p.value)} onSave={p.onSave} />);

export function ListPage({ tab, m, path }: ListsProps & { path: string }) {
  const canEdit = useApp((s) => s.canEdit);
  const [find, setFind] = useState('');
  const [all, setAll] = useState(false);
  const table = useRef<HTMLTableElement>(null);
  const l = m.lists.find((x) => x.path === path);
  if (!l) return <ListsSheet tab={tab} m={m} record={{ title: 'It isn’t here any more', from: 'overview' }}><None title="The list is gone">It may have been renamed, moved or deleted.</None></ListsSheet>;
  const f = LIST_FLOW[l.kind];
  const cols = columnsOf(l);
  const words = cols.filter((c) => c !== 'rating');
  const head = headOf(l.kind);
  const looked = find.trim().toLowerCase();
  const of = (state: ListItem['state']) => l.items.filter((i) => i.state === state && Object.values(saysOf(i)).join(' ').toLowerCase().includes(looked));
  const groups = [
    { name: f.doing ?? 'Under way', items: of('doing') },
    { name: f.statuses[0], items: of('open') },
    { name: f.done[0], items: of('done').reverse(), folds: true },
    { name: f.dropped ?? 'Left out', items: of('dropped'), folds: true },
  ].filter((g) => g.items.length);
  const next = l.items.find((i) => i.state === 'open');
  const lede = [
    [l.doing > 0 && `${l.doing} under way`, l.open > 0 && `${l.open} ${toDo(l.kind)}`, l.done > 0 && `${l.done} ${f.done[0].toLowerCase()}`].filter(Boolean).join(', '),
    next && l.open > 1 && l.kind !== 'Shopping' && `Next is ${plainText(next.title)}`,
    l.wanted ? `What is wanted comes to ${moneyText(l.wanted)}` : '',
  ].filter(Boolean).map((s) => `${s}.`).join(' ');
  const span = words.length + (cols.includes('rating') ? 1 : 0) + 3;
  return (
    <ListsSheet
      tab={tab}
      m={m}
      record={{ title: l.name, from: 'overview', path }}
      lede={cap(lede || `Nothing on it yet. Write the first ${f.one} on the line below.`)}
      acts={<Btn kind="main" disabled={!canEdit} onClick={() => table.current?.querySelector<HTMLElement>('.ps-new .ps-cell')?.focus()}>Add {aOne(l.kind)}</Btn>}
      menu={() => listMenu(l)}
    >
      {l.items.length > FEW && <div className="d-bar"><Find value={find} onChange={setFind} placeholder="Find on this list" /></div>}
      <div className="d-table-box">
        <table ref={table} className="d-table ps-table ps-list" aria-label={l.name}>
          <thead>
            <tr>
              <th aria-label={f.done[0]} />
              <th>{cap(f.one.split(' or ')[0])}</th>
              {words.map((c) => <th key={c} data-n={c === 'price' || undefined}>{head[c]}</th>)}
              {cols.includes('rating') && <th>Rating</th>}
              <th aria-label="More" />
            </tr>
          </thead>
          <tbody>
            <NewLine
              before={<td />}
              cells={[{ key: 'title', name: `Add ${aOne(l.kind)}`, hint: `Add ${aOne(l.kind)}` }, ...words.map((c) => ({ key: c, name: head[c], number: c === 'price' }))]}
              after={<td colSpan={cols.includes('rating') ? 2 : 1} />}
              onAdd={(said) => !!said.title && (addItem(l, said), true)}
            />
          </tbody>
          {groups.map((g) => {
            const shown = g.folds && !all && !looked ? g.items.slice(0, FEW) : g.items;
            return (
              <tbody key={g.name}>
                <tr className="ps-group"><th colSpan={span} scope="rowgroup">{g.name} <span className="d-count">{g.items.length}</span></th></tr>
                {shown.map((i) => {
                  const says = saysOf(i);
                  const href = linkOf(i.link);
                  return (
                    <tr key={i.row} data-done={i.state === 'done' || undefined} onContextMenu={(e) => (e.preventDefault(), openMenu(e, itemMenu(l, i)))}>
                      <td><Tick on={i.state === 'done'} name={`${i.title} is ${f.done[0].toLowerCase()}`} disabled={!canEdit} onChange={(done) => tickItem(l, i, done)} /></td>
                      <td>
                        <Words name="Name" value={i.title} onSave={(title) => title && setItem(l, i, { title })} />
                        {(i.note || href) && <small>{i.note && <Put name="Note" value={i.note} shown={asRead(i.note)} onSave={(note) => setItem(l, i, { note })} />}{i.note && href && '  '}{href && <a className="d-link" href={href} target="_blank" rel="noreferrer">{siteOf(href)}</a>}</small>}
                      </td>
                      {words.map((c) => <td key={c} data-n={c === 'price' || undefined}><Words name={head[c]} number={c === 'price'} value={says[c]} onSave={(v) => setItem(l, i, { [c]: v })} /></td>)}
                      {cols.includes('rating') && <td>{(i.rating || i.state !== 'open') && <PutOne name={`Your rating of ${i.title}`} value={says.rating} add="Rate it" of={i.rating ? [...STARS, { id: '', label: 'None' }] : STARS} onSave={(rating) => setItem(l, i, { rating })} />}</td>}
                      <td><Tool icon="more" name={`More for ${i.title}`} onClick={(e) => openMenu(e.currentTarget, itemMenu(l, i))} /></td>
                    </tr>
                  );
                })}
                {shown.length < g.items.length && <tr><td /><td colSpan={span - 1}><button type="button" className="d-link" onClick={() => setAll(true)}>Show all {g.items.length}</button></td></tr>}
              </tbody>
            );
          })}
        </table>
      </div>
      {!!looked && !groups.length && <None title="Nothing like that on it">Try fewer words.</None>}
      <Part name="About it">
        <Facts of={[['Kind', <PutOne name="Kind" value={l.kind} of={LIST_KINDS} onSave={(v) => setList(l, 'list_kind', v)} />], ['Whose it is', <Put name="Whose it is" value={l.for} add="Yours" onSave={(v) => setList(l, 'list_for', v)} />]]} />
      </Part>
    </ListsSheet>
  );
}
