// Lists opens on what is under way, a line to add to any list, and each list with what is next on it.

import { useState } from 'react';
import { doneStatus, LIST_FLOW, type ListRecord } from '../../../../../../shared/lists';
import { plainText } from '../../../../../../shared/plain-text';
import * as A from '../../../../state/actions';
import { usePartOn } from '../../../../state/modules';
import { useApp } from '../../../../state/store';
import { PackStart } from '../../../kit/pack';
import { Btn, Part, Pick, Row, Rows } from '../../../kit/parts';
import { cap } from '../../today/Line';
import { many } from '../../today/say';
import { listed } from '../self/words';
import { factsOf, ListsSheet, type ListsProps } from './Sheet';
import { addItem, itemMenu, listForm, listMenu, openList, setItem, startList, toDo } from './useLists';

const countsOf = (l: ListRecord) => {
  const f = LIST_FLOW[l.kind];
  return [l.open > 0 && `${l.open} ${toDo(l.kind)}`, l.doing > 0 && f.doing && `${l.doing} ${f.doing.toLowerCase()}`, l.done > 0 && `${l.done} ${f.done[0].toLowerCase()}`].filter(Boolean).map((c) => <span key={String(c)}>{c}</span>);
};

/** Type a thing, choose its list, press Enter. */
function AddLine({ lists }: { lists: ListRecord[] }) {
  const [words, setWords] = useState('');
  const [to, setTo] = useState('');
  const l = lists.find((x) => x.path === to) ?? lists[0];
  return (
    <form
      className="d-bar ps-add"
      onSubmit={(e) => {
        e.preventDefault();
        if (!words.trim()) return;
        addItem(l, { title: words.trim() });
        setWords('');
      }}
    >
      <input className="d-box" value={words} placeholder="Add something" aria-label={`Add to ${l.name}`} onChange={(e) => setWords(e.target.value)} />
      <Pick name="Which list" menu={() => lists.map((x) => ({ label: x.name, checked: x === l, run: () => setTo(x.path) }))}>{l.name}</Pick>
      <Btn type="submit" disabled={!words.trim()}>Add</Btn>
    </form>
  );
}

export function ListsHome({ tab, m }: ListsProps) {
  const canEdit = useApp((s) => s.canEdit);
  const nextOn = usePartOn('lists', 'next');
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
  const buy = m.lists.filter((l) => l.kind === 'Shopping').reduce((n, l) => n + l.open, 0);
  const lede = [m.doing.length > 0 && `${listed(m.doing.map((i) => plainText(i.title)))} ${m.doing.length === 1 ? 'is' : 'are'} under way.`, buy > 0 && `${cap(many(buy))} ${buy === 1 ? 'thing' : 'things'} to buy.`].filter(Boolean).join(' ') || 'Nothing is under way. Pick the next thing below.';
  return (
    <ListsSheet tab={tab} m={m} lede={cap(lede)} acts={<Btn kind="main" disabled={!canEdit} onClick={listForm}>New list</Btn>}>
      {canEdit && <AddLine lists={m.lists} />}
      <div className={under ? 'd-spread ps-two' : undefined} data-lead={under || undefined}>
        <Part name="Your lists" count={m.lists.length}>
          <Rows name="Your lists">
            {m.lists.map((l) => {
              const next = l.items.find((i) => i.state === 'open');
              return (
                <Row
                  key={l.path}
                  name={l.name}
                  say={next ? `Next: ${plainText(next.title)}${next.by ? `, by ${plainText(next.by)}` : ''}` : l.items.length ? `Nothing left to ${LIST_FLOW[l.kind].verb}` : 'Nothing on it yet'}
                  facts={countsOf(l)}
                  aside={l.for ? `For ${l.for}` : undefined}
                  onOpen={() => openList(l.path)}
                  menu={() => [...listMenu(l), { separator: true }, { label: 'Open its note', icon: 'notes', run: () => void A.openPath(l.path, { where: 'beside' }) }, { label: 'Delete', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(l.path) }]}
                />
              );
            })}
          </Rows>
        </Part>
        {under && (
          <Part name="Under way" count={m.doing.length}>
            <Rows name="Under way">
              {m.doing.map((i) => {
                const l = m.lists.find((x) => x.path === i.list)!;
                return <Row key={`${i.list}${i.row}`} name={plainText(i.title)} facts={factsOf(i, true)} acts={<Btn kind="quiet" disabled={!canEdit} onClick={() => setItem(l, i, { status: doneStatus(i.kind) })}>{doneStatus(i.kind)}</Btn>} onOpen={() => openList(i.list)} menu={() => itemMenu(l, i)} />;
              })}
            </Rows>
          </Part>
        )}
      </div>
    </ListsSheet>
  );
}
