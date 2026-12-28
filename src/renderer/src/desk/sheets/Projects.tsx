// Projects: the list of them all, or one of them when the sheet names it.

import type { TabState } from '../../state/workspace';
import { List } from './projects/List';
import { Project } from './projects/Project';

export const ProjectsSheet = ({ tab, focused }: { tab: TabState; focused: boolean }) => (tab.path ? <Project path={tab.path} tab={tab} /> : <List tab={tab} focused={focused} />);
