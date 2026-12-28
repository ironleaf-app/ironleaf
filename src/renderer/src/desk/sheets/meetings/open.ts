// Meetings opened on one of its parts: what was decided, what was asked.

import { getWorkspace, setWorkspace } from '../../../state/layout';
import { openMeetings } from '../../../state/life';
import * as W from '../../../state/workspace';

export function openMeetingsAt(section: 'meetings' | 'decisions' | 'questions' | 'regular', where?: W.Where): void {
  openMeetings(where);
  const at = W.activeTab(getWorkspace());
  if (at.type === 'meetings') setWorkspace((ws) => W.setTabSection(ws, at.id, section));
}
