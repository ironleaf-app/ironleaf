// Every item on every list, as one table.

import { useMemo } from 'react';
import { LIST_EDITABLE, listRecords, listSectionViews } from '../../../../../../shared/lists';
import { Records } from '../self/Records';
import { ListsSheet, type ListsProps } from './Sheet';
import { openList, takeOff } from './useLists';

export default function EveryPage({ tab, m }: ListsProps) {
  const records = useMemo(() => listRecords(m), [m]);
  const items = m.lists.reduce((n, l) => n + l.items.length, 0);
  return (
    <ListsSheet tab={tab} m={m} here="items" room="wide" lede={`${items.toLocaleString('en-AU')} ${items === 1 ? 'thing' : 'things'} on ${m.lists.length} ${m.lists.length === 1 ? 'list' : 'lists'}.`}>
      <Records
        module="lists"
        name="items:0"
        first={listSectionViews('items')[0]}
        records={records}
        editable={LIST_EDITABLE}
        open={(r) => r.path && openList(r.path)}
        remove={(r) => {
          const l = m.lists.find((x) => x.path === r.path);
          const i = l?.items.find((x) => r.ref?.at === 'table' && x.row === r.ref.row);
          if (l && i) void takeOff(l, [i]);
        }}
      />
    </ListsSheet>
  );
}
