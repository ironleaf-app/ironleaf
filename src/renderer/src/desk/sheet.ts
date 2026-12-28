// What every sheet is given.

import type { TabState } from '../state/workspace';

export interface SheetProps {
  tab: TabState;
  /** It is the sheet in front. */
  focused: boolean;
}
