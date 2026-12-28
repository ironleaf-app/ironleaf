// Blocks of your own, tabs, and a table you can filter: what it adds to a note's sheet and to a note's menu.

import { useEffect, useLayoutEffect } from 'react';
import type { NotePart, NotePlace } from '../types';
import { endBlocks, readBlocks } from './readBlocks';
import { readAsks } from './readAsks';
import { readTabs } from './readTabs';

/** Nothing of its own: it tells the page being read how its words stand. */
function Over(at: NotePlace) {
  const { within, path, mode, onPaper } = at;
  // Before it is painted, or every tab would be seen on its first one for a moment.
  useLayoutEffect(() => {
    if (mode !== 'reading' || onPaper || !within.current) return;
    readTabs(within.current, path);
    readAsks(within.current, path);
  });
  useEffect(() => readBlocks(at));
  useEffect(() => {
    const page = within.current;
    return () => void (page && endBlocks(page));
  }, [within, path, mode, onPaper]);
  return null;
}

export const makeNote: NotePart = { Over };
