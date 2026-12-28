// One list, written straight into: a blank line to add, then what is under way, what is to come, and what is done. Beside
// it is what its things were given, or where what is left is to be had; a line of that shows only those.

import { useRef, useState } from 'react';
import { LIST_KINDS } from '../../../../../../shared/life-records';
import { LIST_FLOW, type ListItem, type ListKind, type ListRecord } from '../../../../../../shared/lists';
import { listCut } from '../../../../../../shared/pack-sums';
import { plainText } from '../../../../../../shared/plain-text';
import { plural } from '../../../../../../shared/words';
import { openMenu } from '../../../../components/Menu';
import { useApp } from '../../../../state/store';
import { moneyText } from '../../../../views/workspace/recordParts';
import { Lines, Run } from '../../../kit/figures';
import { Facts } from '../../../kit/pack';
import { Btn, Find, None, Part, Tick, Tool } from '../../../kit/parts';
import { cap } from '../../today/Line';
import { many } from '../../today/say';
import { inOrder, useOrder } from '../ledger';
import { type Kind, useNarrow } from '../narrow';
import { asRead, Cell, NewLine, Put, PutOne } from '../self/Put';
import { listed } from '../self/words';
import { ListsSheet, type ListsProps } from './Sheet';
import { ItemLink, Rate, Start } from './tables';
import { addItem, aOne, columnsOf, headOf, itemMenu, listMenu, saysOf, setItem, setList, tickItem, toDo } from './useLists';

const FEW = 12;
const WRITE_KEYS = [['Enter', 'keep it and go on'], ['Esc', 'put it back'], ['Right click', 'everything else']] as const;
const WHERE: Partial<Record<ListKind, string>> = { Shopping: 'Where to get it', Watching: 'Where it is on', Listening: 'Where it is on' };

/** A cell that may hold a link: it reads plainly, and is changed as it is written. */
const Words = (p: Parameters<typeof Cell>[0]) => (asRead(p.value) === p.value ? <Cell {...p} /> : <Put name={p.name} value={p.value} shown={asRead(p.value)} onSave={p.onSave} />);

/** The lines beside the list, and the ways its numbers and those lines narrow it. */
function cutOf(l: ListRecord, rates: boolean) {
  const f = LIST_FLOW[l.kind];
  const cut = listCut(l.items);
  const is = (id: string) => (i: ListItem) => (cut!.by === 'rating' ? String(i.rating) === id : (i.state === 'open' || i.state === 'doing') && i[cut!.by].trim().toLowerCase() === id.toLowerCase());
  const one = f.one.split(' or ')[0];
  const kinds: Kind<ListItem>[] = [
    { id: 'doing', label: (f.doing ?? 'under way').toLowerCase(), is: (i) => i.state === 'doing' },
    { id: 'open', label: toDo(l.kind), is: (i) => i.state === 'open' },
    { id: 'done', label: f.done[0].toLowerCase(), draw: <Run part={l.done / Math.max(1, l.open + l.doing + l.done)} tone="ok" name={`${l.done} of ${l.open + l.doing + l.done} ${f.done[0].toLowerCase()}`} />, is: (i) => i.state === 'done' },
    { id: 'dropped', label: (f.dropped ?? 'left out').toLowerCase(), is: (i) => i.state === 'dropped' },
    ...(rates ? [{ id: 'bare', label: 'not rated yet', is: (i: ListItem) => i.state === 'done' && !i.rating }] : []),
    ...(cut?.rows ?? []).map((r) => ({ id: `cut:${r.id}`, label: '', aside: true, is: is(r.id) })),
  ];
  const lines = cut && {
    name: cut.by === 'rating' ? 'What you gave them' : cut.by === 'where' ? (WHERE[l.kind] ?? 'Where they are') : 'Who they are for',
    of: cut.rows.map((r) => ({
      id: `cut:${r.id}`,
      name: cut.by === 'rating' ? `${r.id} of 5` : plainText(r.id) || (cut.by === 'where' ? 'Anywhere' : 'Nobody yet'),
      n: r.cost || r.n,
      tone: cut.by === 'rating' ? ('ok' as const) : undefined,
      say: r.cost ? moneyText(r.cost) : cut.by === 'rating' ? r.n > 0 && plural(r.n, one) : `${r.n} ${toDo(l.kind)}`,
    })),
  };
  return { kinds, lines };
}

export function ListPage({ path, ...p }: ListsProps & { path: string }) {
  const l = p.m.lists.find((x) => x.path === path);
  if (!l) return <ListsSheet {...p} record={{ title: 'It isn’t here any more', from: 'overview' }}><None title="The list is gone">It may have been renamed, moved or deleted.</None></ListsSheet>;
  return <Written {...p} l={l} />;
}

function Written({ tab, m, l }: ListsProps & { l: ListRecord }) {
  const canEdit = useApp((s) => s.canEdit);
  const [find, setFind] = useState('');
  const [all, setAll] = useState(false);
  const [order, put] = useOrder(`list:${l.path}`);
  const table = useRef<HTMLTableElement>(null);
  const f = LIST_FLOW[l.kind];
  const cols = columnsOf(l);
  const words = cols.filter((c) => c !== 'rating');
  const rates = cols.includes('rating');
  const head: Record<string, string> = { ...headOf(l.kind), title: cap(f.one.split(' or ')[0]) };
  const { kinds, lines } = cutOf(l, rates);
  const { numbers, of, on, pick } = useNarrow(kinds, l.items, `How ${l.name} stands`);
  const looked = find.trim().toLowerCase();
  const key = order && (order.by === 'price' || order.by === 'rating' ? (i: ListItem) => i[order.by as 'price' | 'rating'] : (i: ListItem) => plainText(saysOf(i)[order.by]));
  const are = (state: ListItem['state']) => of.filter((i) => i.state === state && Object.values(saysOf(i)).join(' ').toLowerCase().includes(looked));
  const groups = [
    { name: f.doing ?? 'Under way', items: are('doing') },
    { name: f.statuses[0], items: are('open') },
    { name: f.done[0], items: are('done').reverse(), folds: true },
    { name: f.dropped ?? 'Left out', items: are('dropped'), folds: true },
  ].filter((g) => g.items.length);
  const doing = l.items.filter((i) => i.state === 'doing');
  const next = l.items.find((i) => i.state === 'open');
  // The numbers say how many of each, once there are two kinds to count.
  const counted = [l.open, l.doing, l.done, l.dropped].filter(Boolean).length > 1;
  const lede = [
    doing.length > 0 && `${listed(doing.map((i) => plainText(i.title)))} ${doing.length === 1 ? 'is' : 'are'} under way`,
    !counted && l.open > 0 && `${cap(many(l.open))} ${toDo(l.kind)}`,
    next && l.kind !== 'Shopping' && `Next is ${plainText(next.title)}${next.by ? `, by ${plainText(next.by)}` : ''}`,
    !next && !doing.length && l.items.length > 0 && `Nothing left to ${f.verb}`,
    l.wanted ? `What is wanted comes to ${moneyText(l.wanted)}` : '',
  ].filter(Boolean).map((s) => `${s}.`).join(' ');
  const span = words.length + (rates ? 1 : 0) + 3;
  const heading = (id: string, end?: boolean) => {
    const at = order?.by === id ? (order.up ? 'up' : 'down') : undefined;
    return (
      <th key={id} data-n={end || undefined}>
        {l.items.length > 1 ? <button type="button" className="g-head" data-end={end || undefined} data-on={at} aria-pressed={!!at} title={at ? 'The other way round' : 'Put them in this order'} onClick={() => put({ by: id, up: at === 'down' })}>{head[id]}</button> : head[id]}
      </th>
    );
  };
  return (
    <ListsSheet
      tab={tab}
      m={m}
      record={{ title: l.name, from: 'overview', path: l.path }}
      lede={cap(lede) || (l.items.length ? undefined : `Nothing on it yet. Write the first ${f.one} on the line below.`)}
      acts={<Btn kind="main" disabled={!canEdit} onClick={() => table.current?.querySelector<HTMLElement>('.ps-new .ps-cell')?.focus()}>Add {aOne(l.kind)}</Btn>}
      menu={() => listMenu(l)}
      top={numbers}
      keys={canEdit && WRITE_KEYS}
    >
      <div className="d-spread ps-two" data-lead>
        <Part name="On the list" count={of.length || undefined} acts={l.items.length > FEW && <Find value={find} onChange={setFind} placeholder="Find on this list" />}>
          <div className="d-table-box">
            <table ref={table} className="d-table ps-table ps-list" aria-label={l.name}>
              <thead>
                <tr>
                  <th aria-label={f.done[0]} />
                  {heading('title')}
                  {words.map((c) => heading(c, c === 'price'))}
                  {rates && heading('rating')}
                  <th aria-label="More" />
                </tr>
              </thead>
              <tbody>
                <NewLine
                  before={<td />}
                  cells={[{ key: 'title', name: `Add ${aOne(l.kind)}`, hint: `Add ${aOne(l.kind)}` }, ...words.map((c) => ({ key: c, name: head[c], number: c === 'price' }))]}
                  after={<td colSpan={rates ? 2 : 1} />}
                  onAdd={(said) => !!said.title && (void addItem(l, said), true)}
                />
              </tbody>
              {groups.map((g) => {
                const sorted = inOrder(g.items, order, key, order?.by === 'price' || order?.by === 'rating');
                const shown = g.folds && !all && !looked && !on ? sorted.slice(0, FEW) : sorted;
                return (
                  <tbody key={g.name}>
                    <tr className="ps-group"><th colSpan={span} scope="rowgroup">{g.name} <span className="d-count">{g.items.length}</span></th></tr>
                    {shown.map((i) => {
                      const says = saysOf(i);
                      return (
                        <tr key={i.row} data-done={i.state === 'done' || undefined} onContextMenu={(e) => (e.preventDefault(), openMenu(e, itemMenu(l, i)))}>
                          <td><Tick on={i.state === 'done'} name={`${i.title} is ${f.done[0].toLowerCase()}`} disabled={!canEdit} onChange={(done) => tickItem(l, i, done)} /></td>
                          <td>
                            <Words name="Name" value={i.title} onSave={(title) => title && setItem(l, i, { title })} />
                            {(i.note || i.link) && <small className="d-facts">{i.note && <span><Put name="Note" value={i.note} shown={asRead(i.note)} onSave={(note) => setItem(l, i, { note })} /></span>}{i.link && <span><ItemLink i={i} /></span>}</small>}
                          </td>
                          {words.map((c) => <td key={c} data-n={c === 'price' || undefined}><Words name={head[c]} number={c === 'price'} value={says[c]} onSave={(v) => setItem(l, i, { [c]: v })} /></td>)}
                          {rates && <td>{(i.rating || i.state !== 'open') && <Rate l={l} i={i} />}</td>}
                          <td className="ps-acts"><span><Start l={l} i={i} /><Tool icon="more" name={`More for ${i.title}`} onClick={(e) => openMenu(e.currentTarget, itemMenu(l, i))} /></span></td>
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
        </Part>
        <div>
          {lines && <Part name={lines.name}><Lines name={lines.name} of={lines.of} value={on} onPick={pick} /></Part>}
          <Part name="About it">
            <Facts of={[['Kind', <PutOne name="Kind" value={l.kind} of={LIST_KINDS} onSave={(v) => setList(l, 'list_kind', v)} />], ['Whose it is', <Put name="Whose it is" value={l.for} add="Yours" onSave={(v) => setList(l, 'list_for', v)} />]]} />
          </Part>
        </div>
      </div>
    </ListsSheet>
  );
}
