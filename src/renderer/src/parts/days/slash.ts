// Checked until: what / offers.

import type { SlashItem } from '../../editor/slash';
import { getWorkspace } from '../../state/layout';
import { activeTab } from '../../state/workspace';

export const DAYS_SLASH: SlashItem[] = [
  {
    label: 'Checked until',
    detail: 'Say this note is right, and for how long',
    keywords: 'verify verified review date expires still right good until',
    about: 'A small tick at its head, and it asks again when the day comes.',
    preview: 'Checked by you, good until March',
    command: 'mark-checked',
    run: () => {
      const { path } = activeTab(getWorkspace());
      if (path) void import('./checking').then((m) => m.askHowLong(path));
    },
  },
];
