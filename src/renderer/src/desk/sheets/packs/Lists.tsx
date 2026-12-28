// Lists: reading, watching, the shopping and any list of your own. Each is a plain note with a table in it, in the
// vault's Lists folder.

import { lazy, Suspense } from 'react';
import { partOn } from '../../../../../shared/life-modules';
import type { SheetProps } from '../../sheet';
import { partOfTab, useModules } from '../../../state/modules';
import { PackSheet } from '../../kit/pack';
import { None, Wait } from '../../kit/parts';
import { ListsHome } from './lists/Home';
import { ListPage } from './lists/List';
import { useLists } from './lists/useLists';

// The table of every item brings the big table with it, so it comes when it is opened.
const EveryPage = lazy(() => import('./lists/Every'));

export function ListsPack({ tab }: SheetProps) {
  const { data: m, error } = useLists();
  const sw = useModules();
  // Parts from before this page answer to the names they had.
  const part = (partOfTab(tab) ?? 'overview').replace(/^classic:?/, '');
  const wait = <PackSheet tab={tab} parts={[]}>{error ? <None title="Lists can’t be read">{error}</None> : <Wait name="Reading your lists" />}</PackSheet>;
  if (!m) return wait;
  if (part.startsWith('list:')) return <ListPage key={part} tab={tab} m={m} path={decodeURIComponent(part.slice(5))} />;
  if (part === 'items' && partOn(sw, 'lists', part)) return <Suspense fallback={wait}><EveryPage tab={tab} m={m} /></Suspense>;
  return <ListsHome tab={tab} m={m} />;
}
