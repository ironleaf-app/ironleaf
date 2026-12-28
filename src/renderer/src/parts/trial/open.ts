// The ways into Try it in pencil, for a menu, a button or the line.

import { isProjectProps } from '../../../../shared/project-file';
import type { MenuItem } from '../../components/Menu';
import { activeTab, open, type Where } from '../../state/workspace';
import { getWorkspace, setWorkspace } from '../../state/layout';
import { getState } from '../../state/store';

export const isProject = (path: string | undefined): path is string => !!path && isProjectProps(getState().byPath.get(path)?.props);
export const openTrial = (path?: string, where: Where = 'beside'): void => setWorkspace((w) => open(w, { type: 'trial', ...(path ? { path } : {}) }, where));
/** The project in front, or the one the page in front belongs to by its sheet. */
export const projectInFront = (): string | undefined => ((t) => (isProject(t.path) ? t.path : undefined))(activeTab(getWorkspace()));
export const trialItem = (path: string): MenuItem => ({ label: 'Try a change in pencil', icon: 'pencil', run: () => openTrial(path) });
