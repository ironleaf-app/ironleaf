// SPDX-License-Identifier: AGPL-3.0-or-later
// Global "New whiteboard" dialog host: reachable from the New menu and Ctrl+K from anywhere in the app.
// Asks for a name or names the board from the chosen template instead of "Untitled canvas 4".

import { useSyncExternalStore } from 'react';
import type { CanvasBoard } from '../../../../../shared/project-canvas';
import { fitTypedName } from '../../../../../shared/paths';
import * as A from '../../../state/actions';
import { getWorkspace } from '../../../state/layout';
import { loadFiles, showError, toast } from '../../../state/store';
import * as W from '../../../state/workspace';
import { TemplateDialog } from './TemplateDialog';

interface OpenRequest {
  folder?: string;
  where?: W.Where;
  resolve(path: string | null): void;
}

let current: OpenRequest | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());

const makeId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');

/** Opens the New whiteboard dialog (choose a name and/or starter template), creates the .canvas file, and opens it. */
export function openNewWhiteboard(folder?: string, where: W.Where = 'tab'): Promise<string | null> {
  return new Promise((resolve) => {
    current = { folder, where, resolve };
    notify();
  });
}

export function WhiteboardDialogHost() {
  const req = useSyncExternalStore(
    (cb) => (listeners.add(cb), () => void listeners.delete(cb)),
    () => current,
  );
  if (!req) return null;

  const close = (result: string | null) => {
    const r = req;
    current = null;
    notify();
    r.resolve(result);
  };

  return (
    <TemplateDialog
      mode="create"
      onClose={() => close(null)}
      onSelect={async ({ template, name }) => {
        try {
          const fit = fitTypedName(name || 'Whiteboard');
          const built = template ? template.build(makeId) : { nodes: [], edges: [] };
          const board: CanvasBoard = {
            nodes: built.nodes,
            edges: built.edges,
            ...(template ? { ironleaf: { template: template.id } } : {}),
          };
          const rel = await window.nv.files.create(
            A.newNoteFolder(req.folder),
            fit.name,
            '.canvas',
            JSON.stringify(board, null, '\t'),
          );
          if (fit.cut) toast('That name was shortened to fit.');
          void loadFiles();
          A.openPath(rel, { where: W.activeTab(getWorkspace()).type === 'empty' ? 'current' : req.where ?? 'tab' });
          close(rel);
        } catch (err) {
          showError(err);
          close(null);
        }
      }}
    />
  );
}
