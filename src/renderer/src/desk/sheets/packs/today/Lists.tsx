// Today's line for lists: what is still needed on the shopping. Nothing else on a list has a day.

import { moduleOn } from '../../../../../../shared/life-modules';
import { plainText } from '../../../../../../shared/plain-text';
import { useModules } from '../../../../state/modules';
import { cap, Line } from '../../today/Line';
import { openList, useLists } from '../lists/useLists';
import { listed } from '../self/words';

export function ListsLine() {
  const on = moduleOn(useModules(), 'lists');
  const { data: m } = useLists(on);
  const need = on ? (m?.lists ?? []).filter((l) => l.kind === 'Shopping' && l.open) : [];
  if (!need.length) return null;
  const items = need.flatMap((l) => l.items.filter((i) => i.state === 'open'));
  return <Line say={`${items.length} ${items.length === 1 ? 'thing' : 'things'} to buy.`} more={cap(listed(items.map((i) => plainText(i.title)), 5))} open={() => openList(need[0].path)} />;
}
