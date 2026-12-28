// A sheet with nothing on it stands for the page the app opens on: a dashboard chosen for that, or Today. It lies on the
// desk, is named, has what lies near it and is marked in the contents as that page.

import { useCallback } from 'react';
import { useDashPrefs } from '../state/dashState';
import { useApp, usePrefs } from '../state/store';
import type { TabState } from '../state/workspace';
import { standsFor } from './lay';

export function useStands(): (tab: TabState) => TabState {
  const today = usePrefs().home;
  const chosen = useDashPrefs().startPage;
  const there = useApp((s) => !!chosen && s.files.some((f) => f.rel === chosen));
  const start = there ? chosen : null;
  return useCallback((tab) => standsFor(tab, start, today), [start, today]);
}
