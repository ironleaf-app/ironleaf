// Every Lists page on its sheet.

import type { ComponentProps } from 'react';
import type { ListItem } from '../../../../../../shared/lists';
import { partOn } from '../../../../../../shared/life-modules';
import { plainText } from '../../../../../../shared/plain-text';
import { linkOf, siteOf } from '../../../../lib/webLink';
import * as A from '../../../../state/actions';
import { useModules } from '../../../../state/modules';
import type { TabState } from '../../../../state/workspace';
import { moneyText } from '../../../../views/workspace/recordParts';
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

/** What is known of an item, for the line under its name. */
export const factsOf = (i: ListItem, list?: boolean) => {
  const href = linkOf(i.link);
  return [list && i.listName, plainText(i.by), plainText(i.where), i.qty, i.price !== null && moneyText(i.price), i.for && `For ${plainText(i.for)}`, i.rating && `${i.rating} of 5`, plainText(i.note), href && <a className="d-link" href={href} target="_blank" rel="noreferrer">{siteOf(href)}</a>].filter(Boolean).map((f, n) => <span key={n}>{f}</span>);
};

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
