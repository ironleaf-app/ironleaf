// A new canvas, from the New menu or Ctrl+K anywhere: asks for its name and what to start from, makes the file, opens it.

import { lazy, Suspense, useSyncExternalStore } from 'react';
import { fitTypedName } from '../../../../../shared/paths';
import { Slip } from '../../../desk/kit/parts';
import * as A from '../../../state/actions';
import { getWorkspace } from '../../../state/layout';
import { loadFiles, showError, toast } from '../../../state/store';
import * as W from '../../../state/workspace';

const Templates = lazy(() => import('../../../desk/sheets/canvas/Templates').then((m) => ({ default: m.Templates })));

let asked: { folder?: string; where: W.Where; answer(path: string | null): void } | null = null;
const heard = new Set<() => void>();
const ask = (next: typeof asked) => {
  asked = next;
  heard.forEach((fn) => fn());
};

/** Resolves to the new file, or null when it was called off. */
export const openNewWhiteboard = (folder?: string, where: W.Where = 'tab') => new Promise<string | null>((answer) => ask({ folder, where, answer }));

export function WhiteboardDialogHost() {
  const now = useSyncExternalStore((fn) => (heard.add(fn), () => void heard.delete(fn)), () => asked);
  if (!now) return null;
  const shut = (path: string | null) => {
    ask(null);
    now.answer(path);
  };
  return (
    <Slip wide name="New canvas" className="cv-dialog" onClose={() => shut(null)}>
      <Suspense>
        <Templates naming onClose={() => shut(null)} onPick={async ({ nodes, edges, template, name }) => {
          try {
            const fit = fitTypedName(name || 'Untitled canvas');
            const rel = await window.nv.files.create(A.newNoteFolder(now.folder), fit.name, '.canvas', JSON.stringify({ nodes, edges, ...(template ? { ironleaf: { template } } : {}) }, null, '\t'));
            if (fit.cut) toast('That name was shortened to fit.');
            void loadFiles();
            A.openPath(rel, { where: W.activeTab(getWorkspace()).type === 'empty' ? 'current' : now.where });
            shut(rel);
          } catch (e) {
            showError(e);
            shut(null);
          }
        }} />
      </Suspense>
    </Slip>
  );
}
