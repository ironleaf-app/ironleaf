// The dashboards there are: kept in Dashboards, or beside a project's own views. Pinned ones first, then the newest.

import { readDashboardV2, type DashboardV2 } from '../../../../../shared/dash-widgets';
import { readBoardText } from '../../../../../shared/project-canvas';
import type { ListedFile } from '../../../../../shared/types';
import { isDashboardPinned } from '../../../state/dashState';

export const savedDashboards = (files: readonly ListedFile[]): ListedFile[] =>
  files
    .filter((f) => /^Dashboards\/.*\.canvas$|\/Views\/[^/]*dashboard\.canvas$/i.test(f.rel))
    .sort((a, b) => Number(isDashboardPinned(b.rel)) - Number(isDashboardPinned(a.rel)) || b.mtime - a.mtime);

/** Its pieces; null for the older kind, cards on a canvas, and for one that can't be read. */
export async function readReport(path: string): Promise<DashboardV2 | null> {
  try {
    const { board, damaged } = readBoardText(await window.nv.files.readText(path));
    return damaged ? null : readDashboardV2(board);
  } catch {
    return null;
  }
}
