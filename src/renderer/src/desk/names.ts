// What each sheet is called: on its spine, in the window's title, and in the contents.

import { NOTE_TYPE } from '../../../shared/note-types';
import { saidName as fileWords } from '../lib/fileNames';
import { looseName } from '../../../shared/loose-name';
import { folderOfNotebookTab } from '../../../shared/notebook';
import { dailyPageTitle } from '../../../shared/notes-list';
import { teamName } from '../components/teams/TeamEntry';
import * as A from '../state/actions';
import { getNoteTypes, folderOfTab, typeOfTab } from '../state/noteTypes';
import { projectInFolder } from '../state/projectWorkspace';
import { recordsTitle } from '../state/recordsTab';
import { getState } from '../state/store';
import type { TabState } from '../state/workspace';
import { areaTitle } from '../views/areaTabs';
import { moduleTitle } from '../views/modules/tabHelpers';
import { saidName } from './work/notes';

const PLACES: Partial<Record<TabState['type'], string>> = {
  today: 'Today', home: 'Today', inbox: 'Inbox', tasks: 'Tasks', projects: 'Projects', people: 'People', meetings: 'Meetings', graph: 'Map', ask: 'Ask AI', index: 'Index', find: 'Find',
  templates: 'Templates', bin: 'Recently deleted', import: 'Import', settings: 'Settings', versions: 'Earlier versions', private: 'Locked', secrets: 'Locked', locked: 'Locked', assets: 'Files and pictures', dashboards: 'Dashboards',
  bookmarks: 'Bookmarks', highlights: 'Highlights', reading: 'Reading list', scan: 'Scan', binder: 'Notebooks', stickies: 'Sticky notes', rules: 'Rules', review: 'Weekly review', changes: 'Changes',
  tidy: 'Tidy up', timeline: 'Timeline', team: 'Teams', 'shared-spaces': 'Shared spaces', abilities: 'Index', look: 'Look', design: 'Design', arrange: 'Arrange', empty: 'Clear desk',
  ahead: 'Ahead', head: 'Empty your head', away: 'Going away', seen: 'What the AI has seen', will: 'A will for your notes', margins: 'Margins', rewind: 'Rewind', 'gone-by': 'Gone by', trial: 'Try it in pencil', 'put-down': 'Put down', blocks: 'Blocks of your own', new: 'New in 10', beside: 'Side by side',
};

export function sheetName(tab: Pick<TabState, 'type' | 'path'>): string {
  const path = tab.path;
  if (tab.type === 'people' && path?.startsWith('person:')) return path.slice(7).replace(/(^|[\s-])\p{L}/gu, (c) => c.toLocaleUpperCase('en-AU'));
  if (tab.type === 'versions' && path) return `Earlier versions of ${A.displayName(path)}`;
  if (tab.type === 'graph' && path) return `Around ${A.displayName(path)}`;
  if (tab.type === 'trial' && path) return `${A.displayName(path)} in pencil`;
  if (tab.type === 'team') return teamName() ?? 'Teams';
  if (tab.type === 'find') return path ? `“${path.replace(/^find:/, '')}”` : 'Find';
  const place = PLACES[tab.type];
  if (place) return place;
  if (!path) return 'Clear desk';
  if (tab.type === 'tag') return `#${path.replace(/^tag:/, '')}`;
  if (tab.type === 'shared-space') return path.split('/').pop() ?? 'Shared space';
  if (tab.type === 'loose') return looseName(path);
  if (tab.type === 'type') {
    const folder = folderOfTab(tab as TabState);
    return folder ? folder.split('/').pop()! : (typeOfTab(tab as TabState) === NOTE_TYPE ? 'All notes' : (getNoteTypes().find((t) => t.id === typeOfTab(tab as TabState))?.plural ?? 'Notes'));
  }
  if (tab.type === 'notebook') {
    const folder = folderOfNotebookTab(path) ?? '';
    return folder.split('/').pop() || (projectInFolder(folder) ? 'Workspace' : 'Notebook');
  }
  if (tab.type === 'records') return recordsTitle(path);
  if (tab.type === 'area') return areaTitle(tab as TabState);
  if (tab.type === 'module') return moduleTitle(tab as TabState);
  if (tab.type === 'project-file') return fileWords(path.split('\n')[1]?.split('/').pop() || 'File');
  if (tab.type === 'media') return fileWords(A.nameOf(path));
  const title = getState().byPath.get(path)?.title ?? A.titleOf(path);
  return saidName({ title, displayTitle: dailyPageTitle(title) || undefined });
}
