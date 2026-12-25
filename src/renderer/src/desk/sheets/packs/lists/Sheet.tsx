// Every Lists page on its sheet.

import type { ComponentProps } from 'react';
import { partOn } from '../../../../../../shared/life-modules';
import * as A from '../../../../state/actions';
import { useModules } from '../../../../state/modules';
import type { TabState } from '../../../../state/workspace';
import { PackSheet } from '../../../kit/pack';
import type { ListsState } from './useLists';

export interface ListsProps {
  tab: TabState;
  m: ListsState;
}

const PARTS = [
  { id: 'overview', label: 'Lists' },
  { id: 'items', label: 'Every item' },
];

export function ListsSheet({ m, menu, ...rest }: Omit<ComponentProps<typeof PackSheet>, 'parts'> & { m: ListsState }) {
  const sw = useModules();
  return (
    <PackSheet
      {...rest}
      parts={PARTS.filter((p) => p.id === 'overview' || (partOn(sw, 'lists', p.id) && m.lists.length > 0))}
      menu={() => [...(menu?.() ?? []), ...(rest.record ? [] : [{ label: 'Show the folder', icon: 'folder' as const, run: () => void A.revealInExplorer(m.folder) }])]}
    />
  );
}
