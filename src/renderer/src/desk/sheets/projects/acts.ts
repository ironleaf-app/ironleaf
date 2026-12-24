// What can be done to a project from any list of them: its standing, finishing, putting away, deleting.

import { projectOwnsFolder, type ProjectEdit } from '../../../../../shared/project-file';
import { PROP_STATUS_WORDS, propStatus, propStatusEdits, type PropStatus } from '../../../../../shared/projects-87';
import { isFinished } from '../../../../../shared/finished';
import { wantsDone } from '../../../../../shared/project-close';
import type { ProjectCard } from '../../../../../shared/types';
import type { MenuItem } from '../../../components/Menu';
import * as A from '../../../state/actions';
import { runEditBatch } from '../../../state/projectWorkspace';
import { showError } from '../../../state/store';

const STANDINGS: PropStatus[] = ['active', 'on-track', 'at-risk', 'off-track', 'on-hold', 'idea', 'finished'];

/** How it stands, as a menu: one choice writes the status and the health together. */
export function standingMenu(p: { status?: string; health?: string }, change: (edits: ProjectEdit[]) => void, canEdit = true): MenuItem[] {
  const now = propStatus(p);
  return STANDINGS.map((v) => ({ label: PROP_STATUS_WORDS[v], checked: now === v, disabled: !canEdit, run: () => change(propStatusEdits(v, p).map((e) => ({ kind: 'set', field: e.field, value: e.value }) as ProjectEdit)) }));
}

/** A change made from a list, said once and undone once. Finishing one with tasks still open asks about them first. */
export function changeCard(c: Pick<ProjectCard, 'path' | 'name'>, edits: ProjectEdit[], finish: (path: string, edits: ProjectEdit[]) => void, words?: string, version?: string): Promise<boolean> {
  if (!edits.length) return Promise.resolve(true);
  if (wantsDone(edits)) {
    finish(c.path, edits);
    return Promise.resolve(false);
  }
  let at = c.path;
  const back = async (n: number) => {
    for (let i = 0; i < n; i++) at = (await window.nv.projects.undo(at)).view.path;
  };
  return runEditBatch({
    edits,
    words,
    apply: async (e) => {
      const r = await window.nv.projects.edit(at, e, version);
      at = r.view.path;
      version &&= r.view.version;
      return r.words;
    },
    rollbackOne: () => back(1),
    undoAll: () => void back(edits.length).catch(showError),
  });
}

const status = (value: string): ProjectEdit[] => [{ kind: 'set', field: 'status', value }];
export function endings(c: Pick<ProjectCard, 'path' | 'name' | 'status'>, change: (edits: ProjectEdit[]) => void, canEdit = true): MenuItem[] {
  const over = isFinished(c.status);
  return [
    over ? { label: 'Bring back', icon: 'undo', disabled: !canEdit, run: () => change(status('active')) } : { label: 'Mark finished', icon: 'check', disabled: !canEdit, run: () => change(status('done')) },
    ...(over ? [] : [{ label: 'Archive', icon: 'folder' as const, disabled: !canEdit, run: () => change(status('archived')) }]),
    // Its folder goes with it only when the folder is its own: a loose file never takes the folder it lies in.
    { label: 'Delete the project', icon: 'trash', danger: true, disabled: !canEdit, run: () => void A.trashPath(projectOwnsFolder(c.path) ? A.folderOf(c.path) : c.path) },
  ];
}
